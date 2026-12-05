import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";

fs.mkdirSync(config.dataDir, { recursive: true });
const db = new DatabaseSync(path.join(config.dataDir, "bot.db"));

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS chats (
    wa_id            TEXT PRIMARY KEY,
    name             TEXT,
    mode             TEXT NOT NULL DEFAULT 'bot',   -- bot | human
    needs_attention  INTEGER NOT NULL DEFAULT 0,
    handoff_reason   TEXT,
    last_customer_at INTEGER,
    last_human_at    INTEGER,
    updated_at       INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    wa_id      TEXT NOT NULL,
    wa_msg_id  TEXT UNIQUE,
    role       TEXT NOT NULL,                       -- customer | bot | operator | system
    text       TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages (wa_id, id);
  CREATE INDEX IF NOT EXISTS idx_messages_role_time ON messages (role, created_at);
`);

// Миграция: номер бота, к которому относится чат (несколько аккаунтов в режиме QR)
if (!db.prepare(`PRAGMA table_info(chats)`).all().some((c) => c.name === "account_id")) {
  db.exec(`ALTER TABLE chats ADD COLUMN account_id TEXT NOT NULL DEFAULT 'api'`);
}

// Миграция: ответ бота на конкретное сообщение по указанию оператора (цитата и пометка в панели)
{
  const cols = db.prepare(`PRAGMA table_info(messages)`).all().map((c) => c.name);
  if (!cols.includes("reply_to")) db.exec(`ALTER TABLE messages ADD COLUMN reply_to INTEGER`);
  if (!cols.includes("directed")) db.exec(`ALTER TABLE messages ADD COLUMN directed INTEGER NOT NULL DEFAULT 0`);
}

// Миграция: настоящий номер телефона клиента (WhatsApp может присылать скрытый id вида …@lid вместо номера)
if (!db.prepare(`PRAGMA table_info(chats)`).all().some((c) => c.name === "phone")) {
  db.exec(`ALTER TABLE chats ADD COLUMN phone TEXT`);
}

// Миграция 1.10: вложения (голосовые, фото), заметки и метки клиента, время начала ожидания оператора
{
  const m = db.prepare(`PRAGMA table_info(messages)`).all().map((c) => c.name);
  if (!m.includes("media")) db.exec(`ALTER TABLE messages ADD COLUMN media TEXT`); // путь к файлу относительно data/media
  if (!m.includes("media_type")) db.exec(`ALTER TABLE messages ADD COLUMN media_type TEXT`); // audio | image
  const c = db.prepare(`PRAGMA table_info(chats)`).all().map((x) => x.name);
  if (!c.includes("note")) db.exec(`ALTER TABLE chats ADD COLUMN note TEXT`);
  if (!c.includes("tags")) db.exec(`ALTER TABLE chats ADD COLUMN tags TEXT`); // через запятую
  if (!c.includes("attention_since")) {
    db.exec(`ALTER TABLE chats ADD COLUMN attention_since INTEGER`);
    db.exec(`UPDATE chats SET attention_since = COALESCE(last_customer_at, updated_at) WHERE needs_attention = 1`);
  }
}

// Передачи оператору (для статистики) и вопросы, на которые бот не нашёл ответа (для пополнения базы знаний)
db.exec(`
  CREATE TABLE IF NOT EXISTS handoffs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    wa_id       TEXT NOT NULL,
    account_id  TEXT,
    kind        TEXT NOT NULL,          -- no_info | asked_human | complaint | sensitive | media | error | other
    reason      TEXT,
    question    TEXT,                   -- вопрос клиента, на который бот не ответил
    created_at  INTEGER NOT NULL,
    answered_at INTEGER,                -- первый ответ оператора после передачи
    answer      TEXT,                   -- текст этого ответа (подсказка для базы знаний)
    gap_status  TEXT                    -- open | added | hidden; NULL — не вопрос для базы знаний
  );
  CREATE INDEX IF NOT EXISTS idx_handoffs_time ON handoffs (created_at);
  CREATE INDEX IF NOT EXISTS idx_handoffs_chat ON handoffs (wa_id, id);
`);

const now = () => Date.now();

export function upsertChat(waId, name, accountId = "api", phone = null) {
  db.prepare(
    `INSERT INTO chats (wa_id, name, account_id, phone, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(wa_id) DO UPDATE SET name = COALESCE(excluded.name, chats.name), phone = COALESCE(excluded.phone, chats.phone)`
  ).run(waId, name ?? null, accountId, phone ?? null, now());
}

export function getChat(waId) {
  return db.prepare(`SELECT * FROM chats WHERE wa_id = ?`).get(waId);
}

export function listChats() {
  return db
    .prepare(
      `SELECT c.*, (SELECT text FROM messages m WHERE m.wa_id = c.wa_id AND m.role <> 'system' ORDER BY id DESC LIMIT 1) AS last_text,
              (SELECT role FROM messages m WHERE m.wa_id = c.wa_id AND m.role <> 'system' ORDER BY id DESC LIMIT 1) AS last_role
       FROM chats c ORDER BY c.needs_attention DESC, c.updated_at DESC LIMIT 500`
    )
    .all();
}

/** Сохраняет сообщение. Возвращает false, если сообщение с таким wa_msg_id уже было (повтор вебхука). */
export function addMessage(waId, role, text, waMsgId = null, { replyTo = null, directed = false, media = null, mediaType = null } = {}) {
  const t = now();
  const res = db
    .prepare(`INSERT OR IGNORE INTO messages (wa_id, wa_msg_id, role, text, created_at, reply_to, directed, media, media_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(waId, waMsgId, role, text, t, replyTo, directed ? 1 : 0, media, mediaType);
  if (res.changes === 0) return false;
  if (role === "operator") answerHandoff(waId, text, t);
  const extra =
    role === "customer" ? ", last_customer_at = ?" : role === "operator" ? ", last_human_at = ?" : "";
  const params = extra ? [t, t, waId] : [t, waId];
  db.prepare(`UPDATE chats SET updated_at = ?${extra} WHERE wa_id = ?`).run(...params);
  return true;
}

export function getMessages(waId, limit = 200) {
  return db
    .prepare(`SELECT * FROM (SELECT * FROM messages WHERE wa_id = ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC`)
    .all(waId, limit);
}

export function setMode(waId, mode, { reason = null, attention = mode === "human" } = {}) {
  // Возврат боту снимает паузу после ответа оператора: бот сразу продолжает разговор
  const resume = mode === "bot" ? ", last_human_at = NULL" : "";
  // Диалог вернули боту без ответа оператора: передача закрыта (в статистике ожидания не учитывается)
  if (mode === "bot") db.prepare(`UPDATE handoffs SET answered_at = 0 WHERE wa_id = ? AND answered_at IS NULL`).run(waId);
  db.prepare(
    `UPDATE chats SET mode = ?, handoff_reason = ?, needs_attention = ?, updated_at = ?${resume},
       attention_since = CASE WHEN ? THEN COALESCE(attention_since, ?) ELSE NULL END WHERE wa_id = ?`
  ).run(mode, reason, attention ? 1 : 0, now(), attention ? 1 : 0, now(), waId);
}

export function clearAttention(waId) {
  db.prepare(`UPDATE chats SET needs_attention = 0, attention_since = NULL WHERE wa_id = ?`).run(waId);
}

export function countBotRepliesSince(ts, accountId) {
  return db
    .prepare(
      `SELECT COUNT(*) AS n FROM messages m JOIN chats c ON c.wa_id = m.wa_id
       WHERE m.role = 'bot' AND m.created_at >= ? AND c.account_id = ?`
    )
    .get(ts, accountId).n;
}

export function hasCustomerMessages(waId) {
  return !!db.prepare(`SELECT 1 FROM messages WHERE wa_id = ? AND role = 'customer' LIMIT 1`).get(waId);
}

export function markAttention(waId) {
  db.prepare(`UPDATE chats SET needs_attention = 1, attention_since = COALESCE(attention_since, ?) WHERE wa_id = ?`).run(now(), waId);
}

/** Удаляет диалоги вместе с сообщениями. Возвращает, сколько диалогов удалено. */
export function deleteChats(ids) {
  let n = 0;
  db.exec("BEGIN");
  try {
    for (const id of ids) {
      db.prepare(`DELETE FROM messages WHERE wa_id = ?`).run(id);
      db.prepare(`DELETE FROM handoffs WHERE wa_id = ? AND (gap_status IS NULL OR gap_status <> 'open')`).run(id);
      n += Number(db.prepare(`DELETE FROM chats WHERE wa_id = ?`).run(id).changes);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return n;
}

/** Id всех диалогов номера. */
export function chatIdsOfAccount(accountId) {
  return db.prepare(`SELECT wa_id FROM chats WHERE account_id = ?`).all(accountId).map((r) => r.wa_id);
}

export function getMessage(id) {
  return db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id);
}

/** Номера бота, к которым привязаны диалоги, но которых больше нет в программе. */
export function orphanAccounts(validIds) {
  const keep = new Set([...validIds, "api", "loadtest"]);
  return db.prepare(`SELECT DISTINCT account_id FROM chats`).all().map((r) => r.account_id).filter((id) => !keep.has(id));
}

/**
 * Переносит диалоги со старого номера бота на новый (номер перепривязали в программе).
 * Если у клиента уже есть диалог на новом номере, переписки объединяются. Возвращает число перенесённых диалогов.
 */
export function moveChats(fromAccount, toAccount) {
  const rows = db.prepare(`SELECT * FROM chats WHERE account_id = ?`).all(fromAccount);
  db.exec("BEGIN");
  try {
    for (const c of rows) {
      const jid = c.wa_id.includes("|") ? c.wa_id.slice(c.wa_id.indexOf("|") + 1) : c.wa_id;
      const target = `${toAccount}|${jid}`;
      db.prepare(`UPDATE messages SET wa_id = ? WHERE wa_id = ?`).run(target, c.wa_id);
      db.prepare(`UPDATE handoffs SET wa_id = ?, account_id = ? WHERE wa_id = ?`).run(target, toAccount, c.wa_id);
      if (db.prepare(`SELECT 1 FROM chats WHERE wa_id = ?`).get(target)) {
        db.prepare(
          `UPDATE chats SET name = COALESCE(name, ?), phone = COALESCE(phone, ?),
             last_customer_at = MAX(COALESCE(last_customer_at, 0), COALESCE(?, 0)),
             needs_attention = MAX(needs_attention, ?), updated_at = MAX(updated_at, ?) WHERE wa_id = ?`
        ).run(c.name, c.phone, c.last_customer_at, c.needs_attention, c.updated_at, target);
        db.prepare(`DELETE FROM chats WHERE wa_id = ?`).run(c.wa_id);
      } else {
        db.prepare(`UPDATE chats SET wa_id = ?, account_id = ? WHERE wa_id = ?`).run(target, toAccount, c.wa_id);
      }
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return rows.length;
}

/** Сообщение по id в WhatsApp (для вложений, которые приходят чуть позже текста). */
export function setMessageText(id, text) {
  db.prepare(`UPDATE messages SET text = ? WHERE id = ?`).run(text, id);
}

export function getMessageByWaId(waMsgId) {
  return db.prepare(`SELECT * FROM messages WHERE wa_msg_id = ?`).get(waMsgId);
}

/** Пути вложений сообщений, созданных раньше ts (для очистки старых файлов). */
export function clearOldMedia(ts) {
  const rows = db.prepare(`SELECT id, media FROM messages WHERE media IS NOT NULL AND created_at < ?`).all(ts);
  db.prepare(`UPDATE messages SET media = NULL WHERE media IS NOT NULL AND created_at < ?`).run(ts);
  return rows.map((r) => r.media);
}

// ---------- Заметки и метки клиента ----------

export function setChatInfo(waId, { note, tags }) {
  if (note !== undefined) db.prepare(`UPDATE chats SET note = ? WHERE wa_id = ?`).run(String(note).slice(0, 2000) || null, waId);
  if (tags !== undefined) {
    const list = [...new Set((Array.isArray(tags) ? tags : String(tags).split(",")).map((t) => String(t).trim().slice(0, 30)).filter(Boolean))].slice(0, 10);
    db.prepare(`UPDATE chats SET tags = ? WHERE wa_id = ?`).run(list.join(",") || null, waId);
  }
}

/** Все метки, которые уже встречались (подсказки в панели). */
export function allTags() {
  const set = new Map();
  for (const r of db.prepare(`SELECT tags FROM chats WHERE tags IS NOT NULL`).all()) for (const t of r.tags.split(",")) set.set(t, (set.get(t) ?? 0) + 1);
  return [...set.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

// ---------- Передачи оператору ----------

export function addHandoff(waId, accountId, { kind, reason, question, gap }) {
  db.prepare(
    `INSERT INTO handoffs (wa_id, account_id, kind, reason, question, created_at, gap_status) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(waId, accountId, kind, reason ?? null, question ?? null, now(), gap ? "open" : null);
}

/** Первый ответ оператора после передачи: запоминаем время и текст (подсказка ответа для базы знаний). */
function answerHandoff(waId, text, t) {
  db.prepare(
    `UPDATE handoffs SET answered_at = ?, answer = ? WHERE id = (SELECT id FROM handoffs WHERE wa_id = ? AND answered_at IS NULL ORDER BY id DESC LIMIT 1)`
  ).run(t, text, waId);
}

export function openGaps() {
  return db.prepare(`SELECT h.*, c.name FROM handoffs h LEFT JOIN chats c ON c.wa_id = h.wa_id WHERE gap_status = 'open' ORDER BY id DESC LIMIT 2000`).all();
}

export function setGapStatus(ids, status) {
  const st = db.prepare(`UPDATE handoffs SET gap_status = ? WHERE id = ? AND gap_status = 'open'`);
  for (const id of ids) st.run(status, id);
}

export function handoffsSince(ts) {
  return db.prepare(`SELECT * FROM handoffs WHERE created_at >= ? AND wa_id NOT LIKE 'loadtest|%'`).all(ts);
}

/** Сообщения клиентов, бота и операторов за период (для статистики). */
export function messagesSince(ts) {
  return db
    .prepare(`SELECT wa_id, role, created_at FROM messages WHERE created_at >= ? AND role <> 'system' AND wa_id NOT LIKE 'loadtest|%' ORDER BY wa_id, id`)
    .all(ts);
}

/** Чаты, где клиент давно ждёт оператора. */
export function waitingChats() {
  return db.prepare(`SELECT wa_id, name, account_id, attention_since FROM chats WHERE needs_attention = 1 AND attention_since IS NOT NULL`).all();
}

/** Вся переписка диалога (для выгрузки в файл). */
export function allMessages(waId) {
  return db.prepare(`SELECT * FROM messages WHERE wa_id = ? ORDER BY id`).all(waId);
}
