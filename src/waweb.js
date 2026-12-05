// Режим «обычный WhatsApp»: вход по QR-коду, как WhatsApp Web на компьютере.
// Можно подключить несколько номеров: у каждого своя сессия, свой QR и свой дневной лимит.
//
// ВНИМАНИЕ: это неофициальный способ (библиотека Baileys). Он нарушает условия WhatsApp,
// и номер могут заблокировать. Подробности в README.
//
// Ограничения, заложенные в код:
//  - бот отвечает только в личных чатах, где клиент написал первым (группы, статусы, каналы игнорируются);
//  - никаких рассылок и сообщений первым;
//  - подключённые номера никогда не переписываются друг с другом: сообщения между ними игнорируются;
//  - дневной лимит ответов бота для каждого номера (см. bot.js);
//  - никаких приёмов обхода блокировок и подмены номеров.

import fs from "node:fs";
import * as log from "./log.js";
import path from "node:path";
import pino from "pino";
import QRCode from "qrcode";
import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  isJidGroup,
  isJidBroadcast,
  isJidNewsletter,
  isJidStatusBroadcast,
  isLidUser,
  isPnUser,
  jidNormalizedUser,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import { config } from "./config.js";

const AUTH_ROOT = path.join(config.dataDir, "wa-auth");
// Резервная копия данных входа: если файл сессии повредится (например, компьютер выключили во время записи),
// программа восстановит его из копии, и номер не придётся подключать заново.
const BACKUP_ROOT = path.join(config.dataDir, "wa-auth-backup");
const MAX_RETRY_MS = 5 * 60 * 1000;

function backupAuth(accountId) {
  const src = path.join(AUTH_ROOT, accountId);
  if (!fs.existsSync(path.join(src, "creds.json"))) return;
  try {
    JSON.parse(fs.readFileSync(path.join(src, "creds.json"), "utf8")); // копируем только целую сессию
    const tmp = path.join(BACKUP_ROOT, `${accountId}.tmp`);
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.cpSync(src, tmp, { recursive: true });
    fs.rmSync(path.join(BACKUP_ROOT, accountId), { recursive: true, force: true });
    fs.renameSync(tmp, path.join(BACKUP_ROOT, accountId));
  } catch (e) {
    log.warn("whatsapp", `Номер «${accountId}»: не удалось сохранить резервную копию сессии: ${e.message}`);
  }
}

/** Если файл сессии пропал или повреждён, а копия есть — восстанавливаем её. */
function restoreAuthIfBroken(accountId) {
  const dir = path.join(AUTH_ROOT, accountId);
  const backup = path.join(BACKUP_ROOT, accountId);
  if (!fs.existsSync(path.join(backup, "creds.json"))) return;
  let broken = !fs.existsSync(path.join(dir, "creds.json"));
  if (!broken) {
    try {
      JSON.parse(fs.readFileSync(path.join(dir, "creds.json"), "utf8"));
    } catch {
      broken = true;
    }
  }
  if (!broken) return;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(backup, dir, { recursive: true });
  log.warn("whatsapp", `Номер «${accountId}»: файл сессии был повреждён или пропал, восстановлен из резервной копии`);
}

function dropBackup(accountId) {
  fs.rmSync(path.join(BACKUP_ROOT, accountId), { recursive: true, force: true });
}
const MAX_AGE_MS = 10 * 60 * 1000; // на сообщения старше 10 минут (пришедшие, пока бот был выключен) бот не отвечает, их ждёт оператор
const KEEP_AGE_MS = 3 * 24 * 60 * 60 * 1000; // более старые не показываем вовсе
const logger = pino({ level: "warn" });

let onMessage = () => {};
let onConnected = () => {};
let cachedVersion = null;
const sessions = new Map(); // accountId → Session

/** Номера (и их скрытые LID-идентификаторы) всех подключённых аккаунтов бота. */
function ownJids() {
  const set = new Set();
  for (const s of sessions.values()) for (const j of s.jids) set.add(j);
  return set;
}

class Session {
  constructor(accountId) {
    this.accountId = accountId;
    this.authDir = path.join(AUTH_ROOT, accountId);
    this.sock = null;
    this.stopped = false;
    this.jids = new Set();
    this.lastKeys = new Map(); // jid → ключ последнего входящего (для «прочитано»)
    this.state = { status: "starting", qrDataUrl: null, me: null, error: null };
    this.retryTimer = null;
    this.retries = 0;
    this.backupTimer = null;
  }

  /** Переподключение с нарастающей паузой: 5 с, 10 с, 20 с… но не реже раза в 5 минут. Попытки не прекращаются. */
  scheduleReconnect(reason) {
    clearTimeout(this.retryTimer);
    const delay = Math.min(5000 * 2 ** this.retries, MAX_RETRY_MS);
    this.retries++;
    log.warn("whatsapp", `Номер «${this.accountId}»: ${reason}. Переподключение через ${Math.round(delay / 1000)} с (попытка ${this.retries})`);
    this.retryTimer = setTimeout(() => this.connect().catch((e) => this.scheduleReconnect(`ошибка подключения: ${e.message}`)), delay);
  }

  async connect() {
    if (this.stopped) return;
    restoreAuthIfBroken(this.accountId);
    const { state: auth, saveCreds } = await useMultiFileAuthState(this.authDir);
    if (!cachedVersion) {
      try {
        ({ version: cachedVersion } = await fetchLatestBaileysVersion());
      } catch {
        // без сети к GitHub используем версию по умолчанию из библиотеки
      }
    }

    const sock = makeWASocket({
      auth,
      ...(cachedVersion ? { version: cachedVersion } : {}),
      logger,
      markOnlineOnConnect: false, // телефон продолжает получать уведомления
      syncFullHistory: false,
    });
    this.sock = sock;
    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
      if (this.sock !== sock) return;
      if (qr) {
        if (this.state.status !== "qr") log.info("whatsapp", `Номер «${this.accountId}»: ждёт сканирования QR-кода`);
        this.state.status = "qr";
        this.state.qrDataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 280 });
      }
      if (connection === "open") {
        this.state.status = "connected";
        this.state.qrDataUrl = null;
        this.state.error = null;
        this.state.me = sock.user?.id?.split(":")[0] ?? null;
        this.jids = new Set([sock.user?.id, sock.user?.lid].filter(Boolean).map(jidNormalizedUser));
        log.info("whatsapp", `Номер «${this.accountId}» подключён: ${log.maskPhone(this.state.me)}${this.retries ? ` (после ${this.retries} попыток)` : ""}`);
        this.retries = 0;
        backupAuth(this.accountId);
        try {
          onConnected(this.accountId, this.state.me);
        } catch (e) {
          log.error("whatsapp", `Номер «${this.accountId}»: ошибка после подключения: ${e.message}`);
        }
        clearInterval(this.backupTimer);
        this.backupTimer = setInterval(() => this.state.status === "connected" && backupAuth(this.accountId), 6 * 60 * 60 * 1000);
      }
      if (connection === "close") {
        const code = lastDisconnect?.error?.output?.statusCode;
        this.state.me = null;
        if (this.stopped) return;
        if (code === DisconnectReason.loggedOut) {
          this.state.status = "logged_out";
          log.warn("whatsapp", `Номер «${this.accountId}»: вышли из аккаунта на телефоне, нужен новый QR-код`);
          this.state.error = "Сессия завершена на телефоне. Отсканируйте QR заново.";
          this.jids = new Set();
          fs.rmSync(this.authDir, { recursive: true, force: true });
          dropBackup(this.accountId); // копия тоже недействительна: WhatsApp завершил сессию
        } else if (code === DisconnectReason.connectionReplaced) {
          this.state.status = "error";
          this.state.error = "Этот номер открыт в другом WhatsApp Web. Закройте его и перезапустите бота.";
          log.error("whatsapp", `Номер «${this.accountId}»: ${this.state.error}`);
          return; // не переподключаемся, чтобы не выбивать друг друга
        } else if (code === DisconnectReason.restartRequired) {
          // Обычный шаг после сканирования QR: WhatsApp просит переподключиться. Это не ошибка
          this.state.status = "starting";
          this.state.error = null;
          log.info("whatsapp", `Номер «${this.accountId}»: QR-код принят, завершаем подключение`);
          clearTimeout(this.retryTimer);
          this.retryTimer = setTimeout(() => this.connect().catch((e) => this.scheduleReconnect(`ошибка подключения: ${e.message}`)), 500);
          return;
        } else {
          this.state.status = "reconnecting";
          this.state.error = lastDisconnect?.error?.message ?? null;
          const offline = /ENOTFOUND|EAI_AGAIN|ENETUNREACH|ECONNREFUSED|ETIMEDOUT|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED/i.test(this.state.error ?? "");
          this.scheduleReconnect(offline ? "нет связи с WhatsApp, похоже, пропал интернет" : `связь потеряна (код ${code ?? "?"}${this.state.error ? ", " + this.state.error : ""})`);
          return;
        }
        // После выхода из аккаунта показываем новый QR-код
        this.retryTimer = setTimeout(() => this.connect().catch((e) => this.scheduleReconnect(`ошибка подключения: ${e.message}`)), 3000);
      }
    });

    sock.ev.on("messages.upsert", ({ messages, type }) => {
      // notify: новое сообщение; append: в том числе сообщения, пришедшие пока программа была выключена или без связи.
      // Повторы отсекает база по id сообщения
      if (type !== "notify" && type !== "append") return;
      const own = ownJids();
      for (const m of messages) {
        const jid = m.key.remoteJid;
        if (!jid || m.key.fromMe) continue;
        if (isJidGroup(jid) || isJidBroadcast(jid) || isJidStatusBroadcast(jid) || isJidNewsletter(jid)) continue;
        if (!isPnUser(jid) && !isLidUser(jid)) continue;
        // Сообщения от других номеров этого же бота игнорируем: аккаунты не общаются между собой
        const alt = m.key.remoteJidAlt ?? m.key.senderPn;
        if (own.has(jidNormalizedUser(jid)) || (alt && own.has(jidNormalizedUser(alt)))) continue;
        const ts = Number(m.messageTimestamp) * 1000;
        const age = ts ? Date.now() - ts : 0;
        if (age > KEEP_AGE_MS) continue;
        const text = extractText(m.message);
        if (text == null) continue; // служебные сообщения (реакции, протокол и т.п.)
        this.lastKeys.set(jid, m.key);
        // Если WhatsApp прислал скрытый id (…@lid), настоящий номер клиента иногда приходит отдельно
        const pn = [jid, alt].find((j) => j && isPnUser(j));
        const msg = { account: this.accountId, id: m.key.id, from: jid, name: m.pushName, text, phone: pn ? jidNormalizedUser(pn).split("@")[0] : null, stale: age > MAX_AGE_MS };
        const media = mediaOf(m.message);
        if (!media) {
          onMessage(msg);
          continue;
        }
        // Голосовое или фото: скачиваем, чтобы ИИ его расшифровал или описал, а оператор мог послушать и посмотреть
        downloadMediaMessage(m, "buffer", {}, { logger, reuploadRequest: sock.updateMediaMessage })
          .then((buffer) => onMessage({ ...msg, media: { ...media, buffer } }))
          .catch((e) => {
            log.warn("whatsapp", `Номер «${this.accountId}»: не удалось скачать вложение: ${e.message}`);
            onMessage(msg);
          });
      }
    });
  }

  async send(jid, text, quote = null) {
    if (this.state.status !== "connected" || !this.sock) throw new Error("WhatsApp не подключён");
    if (ownJids().has(jidNormalizedUser(jid))) throw new Error("Аккаунты бота не пишут друг другу");
    const quoted = quote?.id ? { key: { remoteJid: jid, fromMe: false, id: quote.id }, message: { conversation: quote.text ?? "" } } : undefined;
    await this.sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined);
  }

  async markRead(jid) {
    const key = this.lastKeys.get(jid);
    if (key && this.sock && this.state.status === "connected") await this.sock.readMessages([key]).catch(() => {});
  }

  async logout() {
    if (this.sock) await this.sock.logout().catch(() => {});
  }

  async stop({ removeAuth = false } = {}) {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    clearInterval(this.backupTimer);
    if (removeAuth) await this.logout();
    this.sock?.end?.(undefined);
    this.sock = null;
    if (removeAuth) {
      fs.rmSync(this.authDir, { recursive: true, force: true });
      dropBackup(this.accountId);
    }
  }
}

function extractText(msg) {
  if (!msg) return null;
  const inner = msg.ephemeralMessage?.message ?? msg.viewOnceMessage?.message ?? msg.viewOnceMessageV2?.message ?? msg.documentWithCaptionMessage?.message ?? msg;
  if (inner.conversation) return inner.conversation;
  if (inner.extendedTextMessage?.text) return inner.extendedTextMessage.text;
  if (inner.imageMessage) return `[клиент прислал фото${inner.imageMessage.caption ? `, подпись: ${inner.imageMessage.caption}` : ""}]`;
  if (inner.videoMessage) return `[клиент прислал видео${inner.videoMessage.caption ? `, подпись: ${inner.videoMessage.caption}` : ""}]`;
  if (inner.documentMessage) return `[клиент прислал документ${inner.documentMessage.caption ? `, подпись: ${inner.documentMessage.caption}` : ""}]`;
  if (inner.audioMessage) return "[клиент прислал голосовое сообщение]";
  if (inner.locationMessage) return "[клиент прислал геолокацию]";
  if (inner.stickerMessage) return "[стикер]";
  if (inner.contactMessage) return "[клиент прислал контакт]";
  return null;
}

const MAX_MEDIA = 16 * 1024 * 1024;

/** Голосовые и фото, которые стоит скачать (видео и документы не скачиваем). */
function mediaOf(msg) {
  if (!msg) return null;
  const inner = msg.ephemeralMessage?.message ?? msg.viewOnceMessage?.message ?? msg.viewOnceMessageV2?.message ?? msg;
  const a = inner.audioMessage;
  if (a && Number(a.fileLength ?? 0) <= MAX_MEDIA) return { kind: "audio", mime: a.mimetype || "audio/ogg", ext: "ogg" };
  const i = inner.imageMessage;
  if (i && Number(i.fileLength ?? 0) <= MAX_MEDIA) return { kind: "image", mime: i.mimetype || "image/jpeg", ext: /png/.test(i.mimetype ?? "") ? "png" : /webp/.test(i.mimetype ?? "") ? "webp" : "jpg", caption: i.caption || "" };
  return null;
}

// ---------- Управление аккаунтами ----------

export function init(handler, connectedHandler) {
  onMessage = handler;
  if (connectedHandler) onConnected = connectedHandler;
}

export function startAccount(accountId) {
  if (sessions.has(accountId)) return sessions.get(accountId);
  const s = new Session(accountId);
  sessions.set(accountId, s);
  s.connect().catch((e) => {
    s.state.status = "error";
    s.state.error = e.message;
    s.scheduleReconnect(`ошибка запуска: ${e.message}`);
  });
  return s;
}

export async function removeAccount(accountId) {
  const s = sessions.get(accountId);
  sessions.delete(accountId);
  if (s) await s.stop({ removeAuth: true });
  else fs.rmSync(path.join(AUTH_ROOT, accountId), { recursive: true, force: true });
  dropBackup(accountId);
}

export function accountState(accountId) {
  return sessions.get(accountId)?.state ?? { status: "stopped", qrDataUrl: null, me: null, error: null };
}

function session(accountId) {
  const s = sessions.get(accountId);
  if (!s) throw new Error(`Номер «${accountId}» не подключён`);
  return s;
}

export const sendText = (accountId, jid, text, quote) => session(accountId).send(jid, text, quote);
export const markRead = (accountId, jid) => sessions.get(accountId)?.markRead(jid);
export const logout = (accountId) => session(accountId).logout();
