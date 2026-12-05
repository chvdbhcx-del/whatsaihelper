// Настройки, которые меняются из панели оператора (хранятся в data/settings.json).
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

const FILE = path.join(config.dataDir, "settings.json");

// Ключи ИИ в файле хранятся зашифрованными, если программа запущена в Windows-оболочке (globalThis.__secrets)
const SECRET_FIELDS = ["anthropicApiKey", "openaiApiKey"];
const ENC = "enc:";
let plaintextOnDisk = false;

function decryptFields(o) {
  const out = { ...o };
  for (const f of SECRET_FIELDS) {
    const v = out[f];
    if (typeof v !== "string" || !v) continue;
    if (v.startsWith(ENC)) {
      try {
        out[f] = globalThis.__secrets.decrypt(v.slice(ENC.length));
      } catch {
        out[f] = ""; // расшифровать нельзя (другой пользователь Windows): ключ нужно ввести заново
        console.warn(`Не удалось расшифровать сохранённый ключ (${f}): введите его заново в «Настройках ИИ»`);
      }
    } else if (globalThis.__secrets) plaintextOnDisk = true;
  }
  return out;
}

function encryptFields(o) {
  if (!globalThis.__secrets) return o;
  const out = { ...o };
  for (const f of SECRET_FIELDS) if (typeof out[f] === "string" && out[f]) out[f] = ENC + globalThis.__secrets.encrypt(out[f]);
  return out;
}

function read() {
  try {
    return decryptFields(JSON.parse(fs.readFileSync(FILE, "utf8")));
  } catch {
    return {};
  }
}

function write(obj) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(encryptFields(obj), null, 2), { mode: 0o600 });
}

let current = read();

// Google отключил gemini-2.5-flash для новых ключей: переводим старую настройку на актуальную модель
const RETIRED = { "gemini-2.5-flash": "gemini-3.5-flash", "gemini-2.5-flash-lite": "gemini-3.5-flash-lite" };
const retired = /generativelanguage\.googleapis\.com/.test(current.openaiBaseUrl ?? "") && RETIRED[current.openaiModel];
if (retired) current = { ...current, openaiModel: RETIRED[current.openaiModel] };
if (retired || plaintextOnDisk) {
  // Заодно шифруем ключи, сохранённые прежними версиями открытым текстом
  try {
    write(current);
  } catch {
    // не страшно: поправится при следующем сохранении из панели
  }
}

export function get() {
  return {
    aiProvider: current.aiProvider || process.env.AI_PROVIDER || "anthropic", // anthropic | openai
    anthropicApiKey: current.anthropicApiKey || process.env.ANTHROPIC_API_KEY || "",
    openaiBaseUrl: current.openaiBaseUrl ?? process.env.OPENAI_BASE_URL ?? "",
    openaiApiKey: current.openaiApiKey || process.env.OPENAI_API_KEY || "",
    openaiModel: current.openaiModel ?? process.env.OPENAI_MODEL ?? "",
    dailyLimit: Number.isFinite(current.dailyLimit) ? current.dailyLimit : config.dailyReplyLimit,
    // Пауза перед ответом: бот ждёт, не допишет ли клиент ещё сообщение (настройка из панели, иначе переменная окружения)
    replyDelaySeconds: Number.isFinite(current.replyDelaySeconds) ? current.replyDelaySeconds : process.env.REPLY_DEBOUNCE_SECONDS !== undefined ? Number(process.env.REPLY_DEBOUNCE_SECONDS) : 2,
    // Быстрый режим: модели, которые «размышляют» перед ответом, отвечают без долгих размышлений
    fastAI: current.fastAI ?? true,
    // Понимать голосовые и фото: расшифровка и описание через выбранный ИИ
    mediaAI: current.mediaAI ?? true,
    // Черновик ответа для оператора, когда диалог у него
    aiDrafts: current.aiDrafts ?? true,
    // Через сколько минут ожидания напомнить оператору (0 — не напоминать)
    reminderMinutes: Number.isFinite(current.reminderMinutes) ? current.reminderMinutes : 10,
    workHours: normalizeHours(current.workHours),
    quickReplies: Array.isArray(current.quickReplies) ? current.quickReplies : DEFAULT_QUICK,
  };
}

const DEFAULT_QUICK = [
  { key: "привет", text: "Здравствуйте! Меня зовут …, я специалист поддержки. Слушаю вас." },
  { key: "спасибо", text: "Спасибо за обращение! Если появятся вопросы, пишите сюда в любое время." },
];

/** График работы: дни недели 1–7 (Пн–Вс), время «ЧЧ:ММ». Бот по умолчанию отвечает всегда. */
function normalizeHours(h = {}) {
  const time = (v, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)) ? String(v) : d);
  const days = Array.isArray(h.days) ? [...new Set(h.days.map(Number).filter((d) => d >= 1 && d <= 7))].sort() : [1, 2, 3, 4, 5];
  return {
    enabled: h.enabled === true,
    days,
    from: time(h.from, "09:00"),
    to: time(h.to, "18:00"),
    // В рабочее время: bot — бот отвечает сам; operator — отвечают только операторы, бот работает в нерабочее время
    duringWork: h.duringWork === "operator" ? "operator" : "bot",
  };
}

/** Рабочее ли сейчас время. Если график не включён, время всегда «рабочее». */
export function isWorkTime(at = new Date()) {
  const h = get().workHours;
  if (!h.enabled) return true;
  const day = at.getDay() || 7;
  const mins = at.getHours() * 60 + at.getMinutes();
  const [f, t] = [h.from, h.to].map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)));
  if (!h.days.includes(day)) return false;
  return f <= t ? mins >= f && mins < t : mins >= f || mins < t; // график через полночь
}

const DAY_NAMES = ["", "понедельник", "вторник", "среду", "четверг", "пятницу", "субботу", "воскресенье"];

/** Когда начнётся рабочее время, по-человечески: «сегодня в 09:00», «завтра в 09:00», «в понедельник в 09:00». */
export function nextOpening(at = new Date()) {
  const h = get().workHours;
  if (!h.enabled || !h.days.length) return null;
  for (let i = 0; i < 8; i++) {
    const d = new Date(at);
    d.setDate(d.getDate() + i);
    d.setHours(Number(h.from.slice(0, 2)), Number(h.from.slice(3)), 0, 0);
    if (d <= at || !h.days.includes(d.getDay() || 7)) continue;
    return `${i === 0 ? "сегодня" : i === 1 ? "завтра" : "в " + DAY_NAMES[d.getDay() || 7]} в ${h.from}`;
  }
  return null;
}

// ---------- Номера WhatsApp (режим QR) ----------

export function accounts() {
  return (current.accounts ?? []).map((a) => ({ ...a, dailyLimit: Number.isFinite(a.dailyLimit) ? a.dailyLimit : get().dailyLimit }));
}

export function account(id) {
  return accounts().find((a) => a.id === id) ?? null;
}

function save(next) {
  write(next);
  current = next;
}

export function addAccount(name, id) {
  const list = current.accounts ?? [];
  const acc = { id: id ?? `n${Date.now().toString(36)}`, name: String(name || `Номер ${list.length + 1}`).slice(0, 60) };
  save({ ...current, accounts: [...list, acc] });
  return account(acc.id);
}

export function updateAccount(id, patch) {
  const list = (current.accounts ?? []).map((a) => {
    if (a.id !== id) return a;
    const n = { ...a };
    if (typeof patch.name === "string" && patch.name.trim()) n.name = patch.name.trim().slice(0, 60);
    if (patch.dailyLimit !== undefined && patch.dailyLimit !== "") {
      const v = Math.floor(Number(patch.dailyLimit));
      if (Number.isFinite(v) && v >= 0) n.dailyLimit = v;
    }
    return n;
  });
  save({ ...current, accounts: list });
  return account(id);
}

export function removeAccount(id) {
  // Запоминаем телефон удалённого номера: если его подключат снова, старые диалоги перейдут к нему
  const phone = (current.accounts ?? []).find((a) => a.id === id)?.phone;
  const removedPhones = { ...(current.removedPhones ?? {}) };
  if (phone) removedPhones[id] = phone;
  save({ ...current, removedPhones, accounts: (current.accounts ?? []).filter((a) => a.id !== id) });
}

/** Телефон номера бота, запомненный при последнем подключении. */
export function setAccountPhone(id, phone) {
  if (!phone) return;
  const list = current.accounts ?? [];
  if (!list.some((a) => a.id === id && a.phone !== phone)) return;
  save({ ...current, accounts: list.map((a) => (a.id === id ? { ...a, phone } : a)) });
}

export function removedPhone(id) {
  return current.removedPhones?.[id] ?? null;
}

export function update(patch) {
  const next = { ...current };
  if (typeof patch.anthropicApiKey === "string" && patch.anthropicApiKey.trim()) {
    next.anthropicApiKey = patch.anthropicApiKey.trim();
  }
  if (patch.aiProvider === "anthropic" || patch.aiProvider === "openai") next.aiProvider = patch.aiProvider;
  if (typeof patch.openaiBaseUrl === "string") next.openaiBaseUrl = patch.openaiBaseUrl.trim();
  if (typeof patch.openaiModel === "string") next.openaiModel = patch.openaiModel.trim();
  if (typeof patch.openaiApiKey === "string" && patch.openaiApiKey.trim()) next.openaiApiKey = patch.openaiApiKey.trim();
  if (patch.dailyLimit !== undefined) {
    const n = Math.floor(Number(patch.dailyLimit));
    if (Number.isFinite(n) && n >= 0) next.dailyLimit = n;
  }
  if (patch.replyDelaySeconds !== undefined) {
    const n = Number(patch.replyDelaySeconds);
    if (Number.isFinite(n) && n >= 0 && n <= 30) next.replyDelaySeconds = n;
  }
  if (typeof patch.fastAI === "boolean") next.fastAI = patch.fastAI;
  if (typeof patch.mediaAI === "boolean") next.mediaAI = patch.mediaAI;
  if (typeof patch.aiDrafts === "boolean") next.aiDrafts = patch.aiDrafts;
  if (patch.reminderMinutes !== undefined) {
    const n = Math.floor(Number(patch.reminderMinutes));
    if (Number.isFinite(n) && n >= 0 && n <= 240) next.reminderMinutes = n;
  }
  if (patch.workHours && typeof patch.workHours === "object") next.workHours = normalizeHours({ ...normalizeHours(current.workHours), ...patch.workHours });
  if (Array.isArray(patch.quickReplies)) {
    next.quickReplies = patch.quickReplies
      .map((q) => ({ key: String(q?.key ?? "").trim().replace(/^\/+/, "").replace(/\s+/g, "-").slice(0, 30), text: String(q?.text ?? "").trim().slice(0, 2000) }))
      .filter((q) => q.key && q.text)
      .slice(0, 100);
  }
  save(next);
  return get();
}

// ---------- Резервная копия ----------

/** Настройки для файла резервной копии. Ключи ИИ — только если попросили (файл тогда нужно хранить бережно). */
export function exportable(withKeys) {
  const o = { ...current };
  delete o.removedPhones;
  if (!withKeys) for (const f of SECRET_FIELDS) delete o[f];
  o.accounts = (o.accounts ?? []).map(({ id, name, dailyLimit }) => ({ id, name, dailyLimit }));
  return o;
}

/** Восстановление из копии: номера WhatsApp не трогаем (их всё равно нужно подключать по QR заново). */
export function restore(o) {
  if (!o || typeof o !== "object") throw new Error("Файл не похож на резервную копию");
  const allowed = ["aiProvider", "openaiBaseUrl", "openaiModel", "dailyLimit", "replyDelaySeconds", "fastAI", "mediaAI", "aiDrafts", "reminderMinutes", "workHours", "quickReplies", ...SECRET_FIELDS];
  const patch = {};
  for (const k of allowed) if (o[k] !== undefined) patch[k] = o[k];
  for (const f of SECRET_FIELDS) if (typeof patch[f] === "string" && patch[f].startsWith(ENC)) delete patch[f]; // зашифрованный ключ с другого компьютера не расшифровать
  update(patch);
}
