import * as db from "./db.js";
import * as wa from "./whatsapp.js";
import fs from "node:fs";
import path from "node:path";
import { generateReply, draftReply, describeMedia } from "./ai.js";
import { config } from "./config.js";
import * as settings from "./settings.js";
import * as log from "./log.js";

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Сколько ответов бота отправлено сегодня с этого номера и какой у него лимит. */
export function usageToday(accountId = "api") {
  if (accountId === "loadtest") return { sent: db.countBotRepliesSince(startOfToday(), accountId), limit: 0 }; // тестовые чаты без лимита
  const limit = accountId === "api" ? settings.get().dailyLimit : settings.account(accountId)?.dailyLimit ?? settings.get().dailyLimit;
  return { sent: db.countBotRepliesSince(startOfToday(), accountId), limit };
}

const timers = new Map(); // wa_id → таймер ответа
const busy = new Set(); // wa_id, для которых сейчас идёт генерация
const again = new Set(); // пришли новые сообщения во время генерации

/** Вызывается на каждое входящее сообщение клиента. */
export function onIncoming(msg) {
  const account = msg.account ?? "api";
  const chatId = msg.account ? `${msg.account}|${msg.from}` : msg.from;
  db.upsertChat(chatId, msg.name, account, msg.phone ?? (/^\d+$/.test(msg.from) ? msg.from : null));
  const file = msg.media ? saveMedia(msg.id, msg.media) : null;
  const isNew = db.addMessage(chatId, "customer", msg.text, msg.id, file ? { media: file, mediaType: msg.media.kind } : {});
  if (!isNew) return; // повторная доставка вебхука
  if (file && !msg.stale) {
    // Голосовое или фото: сначала ИИ расшифровывает или описывает его, потом бот отвечает
    const row = db.getMessageByWaId(msg.id);
    pendingMedia.add(chatId);
    describeMedia(msg.media)
      .then((text) => {
        if (!text) return;
        const label = msg.media.kind === "audio" ? "Голосовое сообщение" : "Фото";
        db.setMessageText(row.id, `${label}: ${text}${msg.media.caption ? `\nПодпись: ${msg.media.caption}` : ""}`);
        log.info("ai", `${label} от ${log.maskPhone(chatId)} ${msg.media.kind === "audio" ? "расшифровано" : "описано"} ИИ`);
      })
      .finally(() => {
        pendingMedia.delete(chatId);
        schedule(chatId);
      });
  }
  if (msg.stale) {
    // Сообщение пришло, пока программа была выключена, и уже устарело: бот не отвечает невпопад, ждём оператора
    db.markAttention(chatId);
    log.info("message", `Входящее от ${log.maskPhone(chatId)}, пришедшее пока программа была выключена: ждёт оператора, номер «${account}»`);
    return;
  }
  log.info("message", `Входящее от ${log.maskPhone(chatId)} (${file ? (msg.media.kind === "audio" ? "голосовое" : "фото") : `${msg.text.length} симв.`}), номер «${account}»`);
  wa.markRead(msg.id, chatId);
  if (!pendingMedia.has(chatId)) schedule(chatId);
}

const pendingMedia = new Set(); // чаты, где ИИ ещё расшифровывает голосовое или описывает фото
const MEDIA_DIR = path.join(config.dataDir, "media");

function saveMedia(id, media) {
  try {
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    const name = `${String(id).replace(/[^\w-]/g, "").slice(0, 80) || Date.now()}.${media.ext || (media.kind === "audio" ? "ogg" : "jpg")}`;
    fs.writeFileSync(path.join(MEDIA_DIR, name), media.buffer);
    return name;
  } catch (e) {
    log.warn("message", `Не удалось сохранить вложение: ${e.message}`);
    return null;
  }
}

export function mediaPath(name) {
  if (!/^[\w-]+\.\w+$/.test(String(name))) return null;
  const p = path.join(MEDIA_DIR, name);
  return fs.existsSync(p) ? p : null;
}

/** Вложения старше 30 дней удаляем: переписка остаётся, файлы не копятся. */
function cleanMedia() {
  for (const name of db.clearOldMedia(Date.now() - 30 * 864e5)) {
    try {
      fs.rmSync(path.join(MEDIA_DIR, name), { force: true });
    } catch {
      // не страшно
    }
  }
}
setTimeout(cleanMedia, 60_000).unref?.();
setInterval(cleanMedia, 12 * 3600_000).unref?.();

function schedule(waId) {
  clearTimeout(timers.get(waId));
  if (pendingMedia.has(waId)) return; // ответим, когда ИИ разберёт вложение
  timers.set(
    waId,
    setTimeout(() => {
      timers.delete(waId);
      respond(waId).catch((e) => log.error("bot", `Сбой обработки ${log.maskPhone(waId)}: ${e.stack || e.message}`));
    }, settings.get().replyDelaySeconds * 1000)
  );
}

/** Есть ли ответ бота или оператора после последнего сообщения клиента (ответ ботом на более раннее сообщение не считается). */
function answered(history) {
  const last = history.findLast((m) => m.role === "customer");
  if (!last) return true;
  return history.some((m) => m.id > last.id && (m.role === "operator" || (m.role === "bot" && (!m.reply_to || m.reply_to >= last.id))));
}

function botMayAnswer(chat) {
  if (chat.mode !== "bot") return false;
  // По графику в рабочее время отвечают операторы, бот работает в нерабочее
  const h = settings.get().workHours;
  if (h.enabled && h.duringWork === "operator" && settings.isWorkTime()) return false;
  // Оператор недавно писал в этот чат: не перебиваем его
  if (chat.last_human_at && Date.now() - chat.last_human_at < config.humanPauseMs) return false;
  return true;
}

async function respond(waId) {
  if (busy.has(waId)) {
    again.add(waId);
    return;
  }
  const chat = db.getChat(waId);
  if (!chat) return;
  if (!botMayAnswer(chat)) {
    db.markAttention(waId); // клиент ждёт ответа оператора
    log.info("message", `${log.maskPhone(waId)}: диалог у оператора, бот молчит`);
    return;
  }

  const { sent, limit } = usageToday(chat.account_id);
  if (limit > 0 && sent >= limit) {
    // Лимит на сегодня исчерпан: бот молчит, диалог ждёт оператора
    // Завтра бот снова начнёт отвечать сам
    db.markAttention(waId);
    const note = `Дневной лимит ответов бота (${limit}) исчерпан, клиент ждёт оператора`;
    if (db.getMessages(waId, 1).at(-1)?.text !== note) db.addMessage(waId, "system", note);
    log.warn("limit", `Лимит ${sent}/${limit} на номере «${chat.account_id}» исчерпан: ${log.maskPhone(waId)} ждёт оператора`);
    return;
  }

  busy.add(waId);
  try {
    const history = db.getMessages(waId, config.ai.history + 10);
    if (answered(history)) return; // уже ответили
    const started = Date.now();
    const result = await generateReply(history, chat.account_id, null, chat);
    if (!result) return;
    log.info("ai", `Ответ ИИ для ${log.maskPhone(waId)} за ${((Date.now() - started) / 1000).toFixed(1)} с${result.handoff ? ", с передачей оператору" : ""}`);

    // Пока модель думала, оператор мог перехватить или удалить чат
    const fresh = db.getChat(waId);
    if (!fresh) return;
    if (!botMayAnswer(fresh)) {
      log.info("message", `${log.maskPhone(waId)}: оператор взял диалог, пока ИИ думал; ответ не отправлен`);
      return;
    }

    await wa.sendText(waId, result.reply);
    db.addMessage(waId, "bot", result.reply);
    log.info("message", `Ответ бота отправлен ${log.maskPhone(waId)} (${sent + 1}/${limit || "∞"} за сегодня)`);

    if (result.handoff) {
      db.setMode(waId, "human", { reason: result.handoff_reason || "Бот передал диалог" });
      recordHandoff(waId, chat.account_id, result, history);
      db.addMessage(waId, "system", `Передано оператору: ${result.handoff_reason || "без причины"}`);
      log.info("message", `Передано оператору ${log.maskPhone(waId)}: ${result.handoff_reason || "без причины"}`);
    }
  } catch (e) {
    log.error("message", `Не удалось ответить ${log.maskPhone(waId)}: ${e.message}`);
    db.setMode(waId, "human", { reason: `Ошибка отправки: ${e.message.slice(0, 200)}` });
    db.addHandoff(waId, chat.account_id, { kind: "error", reason: e.message.slice(0, 200) });
  } finally {
    busy.delete(waId);
    if (again.delete(waId)) schedule(waId);
  }
}

const KINDS = ["no_info", "asked_human", "complaint", "sensitive", "media", "error", "other"];

/** Причина передачи для статистики, а вопрос без ответа — в «Вопросы без ответа» базы знаний. */
function recordHandoff(waId, accountId, result, history) {
  let kind = KINDS.includes(result.handoff_kind) ? result.handoff_kind : "";
  const reason = result.handoff_reason || "";
  const lastCustomer = history.filter((m) => m.role === "customer").slice(-3);
  if (!kind) {
    // Модель не указала причину: угадываем по тексту
    if (/^Ошибка ИИ/.test(reason)) kind = "error";
    else if (/(просит|хочет|позвать).{0,20}(человек|оператор|менеджер|специалист)/i.test(reason)) kind = "asked_human";
    else if (/(жалоб|недовол|раздраж|груб)/i.test(reason)) kind = "complaint";
    else if (/(возврат|деньг|оплат|аккаунт|юрид|договор)/i.test(reason)) kind = "sensitive";
    else if (/(нет (в|ин|отв|дан)|не знаю|неизвест|уточн|базе знаний)/i.test(reason)) kind = "no_info";
    else kind = "other";
  }
  if (kind !== "error" && lastCustomer.at(-1)?.media && /^\[клиент прислал/.test(lastCustomer.at(-1).text)) kind = "media";
  let question = "";
  if (kind === "no_info") {
    question = (result.question || "").trim() || lastCustomer.at(-1)?.text || "";
    question = question.replace(/\s+/g, " ").slice(0, 300);
  }
  db.addHandoff(waId, accountId, { kind, reason: reason.slice(0, 300), question, gap: kind === "no_info" && !!question });
}

// ---------- Черновик ответа для оператора ----------

const drafts = new Map(); // wa_id → { key, text | promise }

/** Черновик ответа на последние сообщения клиента. Один запрос к ИИ на каждое новое сообщение клиента. */
export async function draftFor(waId) {
  if (!settings.get().aiDrafts) return { text: null, off: true };
  const chat = db.getChat(waId);
  if (!chat) throw new Error("Диалог не найден");
  const history = db.getMessages(waId, config.ai.history + 10);
  const last = history.findLast((m) => m.role === "customer");
  // Черновик нужен, пока оператор не ответил на последнее сообщение клиента (ответ бота о передаче не в счёт)
  if (!last || history.some((m) => m.id > last.id && m.role === "operator")) return { text: null };
  const key = `${last.id}|${last.text.length}`;
  const hit = drafts.get(waId);
  if (hit?.key === key) return { text: await hit.value, forMessage: last.id };
  const value = draftReply(history, chat.account_id, chat).catch((e) => {
    drafts.delete(waId);
    throw e;
  });
  drafts.set(waId, { key, value });
  if (drafts.size > 200) drafts.delete(drafts.keys().next().value);
  return { text: await value, forMessage: last.id };
}

// ---------- Напоминания оператору ----------

const reminded = new Map(); // wa_id → { since, count }

/** Раз в минуту: клиенты, которые ждут оператора дольше заданного, — запись в журнал и уведомление Windows. */
function remindOperators() {
  const mins = settings.get().reminderMinutes;
  if (!mins) return;
  if (settings.get().workHours.enabled && !settings.isWorkTime()) return; // ночью операторов не будим
  const now = Date.now();
  const waiting = db.waitingChats();
  const due = [];
  for (const c of waiting) {
    const r = reminded.get(c.wa_id);
    const prev = r?.since === c.attention_since ? r.count : 0;
    // Напоминаем через N минут, потом ещё через N и через 2N (не больше трёх раз)
    const at = c.attention_since + mins * 60_000 * [1, 2, 4][prev];
    if (prev >= 3 || now < at) continue;
    reminded.set(c.wa_id, { since: c.attention_since, count: prev + 1 });
    due.push({ ...c, minutes: Math.round((now - c.attention_since) / 60_000) });
  }
  for (const id of reminded.keys()) if (!waiting.some((c) => c.wa_id === id)) reminded.delete(id);
  if (!due.length) return;
  const longest = due.reduce((a, b) => (a.minutes > b.minutes ? a : b));
  const who = log.maskPhone(longest.wa_id); // имена клиентов в журнал не пишем
  log.warn(
    "message",
    due.length === 1
      ? `Клиент ждёт оператора уже ${longest.minutes} мин: ${who}`
      : `Клиенты ждут оператора: ${due.length}, дольше всех ${who} — ${longest.minutes} мин`
  );
}
setInterval(remindOperators, 60_000).unref?.();

/**
 * Оператор вернул диалог боту: если последнее сообщение клиента осталось без ответа, бот отвечает на него сразу,
 * учитывая всю переписку, включая ответы оператора. Дальше бот отвечает как обычно.
 */
export function resumeBot(waId) {
  if (!answered(db.getMessages(waId, 50))) {
    log.info("message", `${log.maskPhone(waId)}: диалог возвращён боту, отвечаем на последнее сообщение клиента`);
    schedule(waId);
  }
}

/** Ответ оператора из панели. */
export async function operatorSend(waId, text) {
  // Писать можно только тем, кто сам написал первым: никаких рассылок
  if (!db.hasCustomerMessages(waId)) throw new Error("Клиент ещё не писал в этот чат");
  await wa.sendText(waId, text);
  db.addMessage(waId, "operator", text);
  log.info("message", `Оператор ответил ${log.maskPhone(waId)}`);
  db.clearAttention(waId);
}

/**
 * Оператор попросил бота ответить на конкретное сообщение клиента (с необязательным указанием, что сказать).
 * Ответ уходит цитатой на это сообщение. Режим чата не меняется: если диалог у оператора, он у него и остаётся.
 */
export async function botReplyTo(waId, messageId, hint = "") {
  const chat = db.getChat(waId);
  if (!chat) throw new Error("Диалог не найден");
  const target = db.getMessage(messageId);
  if (!target || target.wa_id !== waId || target.role !== "customer") throw new Error("Можно выбрать только сообщение клиента из этого диалога");
  const { sent, limit } = usageToday(chat.account_id);
  if (limit > 0 && sent >= limit) throw new Error(`Дневной лимит ответов бота (${limit}) исчерпан`);
  if (busy.has(waId)) throw new Error("Бот уже готовит ответ в этом чате, подождите пару секунд");

  // Если бот и так собирался ответить на последнее сообщение, отменяем это: ответим один раз, по указанию
  const lastCustomer = db.getMessages(waId, 50).findLast((m) => m.role === "customer");
  if (lastCustomer?.id === messageId) clearTimeout(timers.get(waId));

  busy.add(waId);
  try {
    const history = db.getMessages(waId, config.ai.history + 60);
    const started = Date.now();
    const result = await generateReply(history, chat.account_id, { messageId, hint: hint.trim().slice(0, 1000) });
    if (!result) throw new Error("Нечего отвечать");
    if (result.handoff && /^Ошибка ИИ/.test(result.handoff_reason || "")) throw new Error(result.handoff_reason);
    await wa.sendText(waId, result.reply, { id: target.wa_msg_id, text: target.text });
    db.addMessage(waId, "bot", result.reply, null, { replyTo: messageId, directed: true });
    db.clearAttention(waId);
    log.info("message", `Бот ответил ${log.maskPhone(waId)} на выбранное сообщение по указанию оператора${hint ? " (с подсказкой)" : ""} за ${((Date.now() - started) / 1000).toFixed(1)} с`);
    return result.reply;
  } finally {
    busy.delete(waId);
    if (again.delete(waId)) schedule(waId);
  }
}

/**
 * Номер бота подключился. Если в программе остались диалоги удалённого номера, переносим их сюда:
 * тот же телефон (номер перепривязали) или это единственный номер в программе.
 */
export function onAccountConnected(accountId, me) {
  settings.setAccountPhone(accountId, me);
  const all = settings.accounts();
  for (const old of db.orphanAccounts(all.map((a) => a.id))) {
    const oldPhone = settings.removedPhone(old);
    const sameNumber = oldPhone && me && oldPhone === me;
    if (!sameNumber && (oldPhone || all.length !== 1)) continue;
    const n = db.moveChats(old, accountId);
    if (n) log.info("whatsapp", `Диалоги удалённого номера «${old}» (${n}) перенесены на номер «${accountId}»`);
  }
}
