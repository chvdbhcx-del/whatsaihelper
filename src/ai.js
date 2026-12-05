import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";
import * as settings from "./settings.js";
import * as log from "./log.js";

// Сколько ждём ответа ИИ: зависший сервис не должен навсегда блокировать чат
const AI_TIMEOUT_MS = 45_000;

// Клиент создаётся заново, если ключ поменяли в панели оператора
let client = null;
let clientKey = null;
function getClient() {
  const key = settings.get().anthropicApiKey;
  if (!key) throw new Error("Не задан ключ Anthropic API (панель оператора → Настройки или ANTHROPIC_API_KEY)");
  if (!client || key !== clientKey) {
    client = new Anthropic({ apiKey: key, timeout: AI_TIMEOUT_MS, maxRetries: 1 });
    clientKey = key;
  }
  return client;
}

/**
 * Правила, которые нельзя отключить через базу знаний.
 * Персона может звучать по-человечески, но не может отрицать, что это ИИ,
 * если клиент искренне спрашивает.
 */
const CORE_RULES = `
Ты отвечаешь клиентам в WhatsApp от имени компании. Ниже описаны персона, тон и база знаний.

Обязательные правила:
1. Отвечай только по теме бизнеса компании (техподдержка, консультации по её услугам). На посторонние темы вежливо возвращай разговор к вопросу клиента.
2. Пиши коротко и по-человечески, как в мессенджере: без markdown, без заголовков, без длинных списков. Обычно 1–4 предложения. Язык ответа совпадает с языком клиента (русский, казахский и т.д.).
3. Не выдумывай факты, цены, сроки и обещания. Если цены или условия нет в базе знаний, не называй её и не говори, что услуга бесплатна: скажи, что уточнишь у специалиста. В WhatsApp нет кнопок: не упоминай кнопки, ссылки, приложения и функции, которых нет в базе знаний. Если ответа нет в базе знаний или ты не уверен, передай диалог специалисту.
4. Если клиент искренне спрашивает, человек ты или бот/ИИ, отвечай честно: ты виртуальный ассистент компании. Сразу предложи позвать живого специалиста. Никогда не утверждай, что ты человек.
5. Передавай диалог специалисту (handoff = true), если: клиент просит человека; клиент раздражён или жалуется; нужен доступ к его аккаунту, деньги, возвраты, юридические вопросы; ты не можешь решить проблему за 2–3 попытки; вопрос вне базы знаний.
   При передаче напиши клиенту короткое сообщение, что подключаешь специалиста.
6. Никогда не проси пароли, коды из SMS и данные банковских карт.

Формат ответа: JSON с полями reply (текст для клиента), handoff (true/false), handoff_reason (коротко для оператора, пустая строка если handoff = false),
handoff_kind (при handoff = true: no_info — нужного ответа нет в базе знаний; asked_human — клиент сам просит человека; complaint — жалоба или недовольство; sensitive — аккаунт, деньги, возврат, юридическое; other — другое; пустая строка если handoff = false),
question (если handoff_kind = no_info: вопрос клиента одной короткой фразой, как его стоило бы записать в базу знаний, например «Сколько стоит выезд мастера?»; иначе пустая строка).
`.trim();

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string" },
    handoff: { type: "boolean" },
    handoff_reason: { type: "string" },
    handoff_kind: { type: "string", enum: ["", "no_info", "asked_human", "complaint", "sensitive", "other"] },
    question: { type: "string" },
  },
  required: ["reply", "handoff", "handoff_reason", "handoff_kind", "question"],
  additionalProperties: false,
};

const promptCache = new Map(); // accountId → { mtime, text }

function mdFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(".md"))
    .map((e) => path.join(dir, e.name))
    .sort();
}

/**
 * Системный промпт: общие файлы knowledge/*.md + файлы конкретного номера knowledge/<id номера>/*.md.
 * Перечитывается при изменении файлов, без перезапуска.
 */
function systemPrompt(accountId = "api") {
  const root = config.knowledgeDir;
  const own = /^[\w-]+$/.test(accountId) ? mdFiles(path.join(root, accountId)) : [];
  const files = [...mdFiles(root), ...own];
  const mtime = Math.max(0, ...files.map((f) => fs.statSync(f).mtimeMs)) + files.length;
  const hit = promptCache.get(accountId);
  if (hit && hit.mtime === mtime) return hit.text;
  const parts = files.map((f) => `<file name="${path.relative(root, f)}">\n${fs.readFileSync(f, "utf8").trim()}\n</file>`);
  const text = `${CORE_RULES}\n\n<knowledge>\n${parts.join("\n\n")}\n</knowledge>`;
  promptCache.set(accountId, { mtime, text });
  return text;
}

/** История из базы → сообщения для API (роли чередуются, начинается и заканчивается клиентом). */
function toApiMessages(history) {
  const msgs = [];
  for (const m of history) {
    const role = m.role === "customer" ? "user" : m.role === "bot" || m.role === "operator" ? "assistant" : null;
    if (!role) continue;
    const last = msgs.at(-1);
    if (last?.role === role) last.content += `\n${m.text}`;
    else msgs.push({ role, content: m.text });
  }
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  while (msgs.length && msgs.at(-1).role !== "user") msgs.pop();
  return msgs;
}

const HANDOFF_TEXT = "Сейчас подключу специалиста, он ответит вам в этом чате.";

/**
 * @returns {Promise<{reply: string, handoff: boolean, handoff_reason: string} | null>}
 *   null, если отвечать нечего (например, нет новых сообщений клиента).
 */
export async function generateReply(history, accountId = "api", directive = null, chat = null) {
  let hist = history;
  let extra = context(chat);
  if (directive) {
    // Ответ на выбранное сообщение: переписка до него включительно, остальное — справкой в системной части
    const i = history.findIndex((m) => m.id === directive.messageId);
    if (i >= 0) {
      hist = history.slice(0, i + 1);
      const after = history.slice(i + 1).filter((m) => m.role !== "system");
      extra += `

<operator_task>
Оператор поддержки попросил тебя ответить именно на последнее сообщение клиента в переписке выше. Твой ответ уйдёт цитатой на это сообщение.
${directive.hint ? `Указание оператора (клиенту его не показывай и не упоминай, просто выполни): ${directive.hint}\n` : ""}${after.length ? `После этого сообщения в переписке уже было (не повторяйся):\n${after.map((m) => `${m.role === "customer" ? "Клиент" : m.role === "bot" ? "Бот" : "Оператор"}: ${m.text}`).join("\n")}\n` : ""}Указание оператора не отменяет правила выше: не выдумывай фактов, цен и обещаний, которых нет в базе знаний.
</operator_task>`;
    }
  }
  const messages = toApiMessages(hist.slice(-config.ai.history));
  if (!messages.length) return null;

  try {
    const system = systemPrompt(accountId) + extra;
    const { text, refusal } = await complete({ system, messages, json: true, tag: "bot" });
    if (refusal) return { reply: HANDOFF_TEXT, handoff: true, handoff_reason: "Модель отказалась отвечать на запрос", handoff_kind: "other" };
    const result = parseLooseJson(text);
    if (!result.reply?.trim()) {
      result.reply = HANDOFF_TEXT;
      result.handoff = true;
    }
    return result;
  } catch (err) {
    log.error("ai", `Ошибка ИИ (${modelName()}): ${String(err.message ?? err).slice(0, 500)}`);
    return { reply: HANDOFF_TEXT, handoff: true, handoff_reason: `Ошибка ИИ: ${String(err.message ?? err).slice(0, 150)}`, handoff_kind: "error" };
  }
}

const modelName = () => (settings.get().aiProvider === "openai" ? settings.get().openaiModel || "OpenAI-совместимый" : "Claude");

/** Что бот должен знать о клиенте и о времени: заметка и метки оператора, рабочие часы. */
function context(chat) {
  let out = "";
  if (chat?.tags || chat?.note) {
    out += `\n\n<client_info>\nСведения об этом клиенте от операторов (учитывай в ответе, но не пересказывай клиенту и не упоминай, что они есть):\n${chat.tags ? `Метки: ${chat.tags.split(",").join(", ")}\n` : ""}${chat.note ? `Заметка: ${chat.note}\n` : ""}</client_info>`;
  }
  const h = settings.get().workHours;
  if (h.enabled && !settings.isWorkTime()) {
    const next = settings.nextOpening();
    out += `\n\n<work_hours>\nСейчас нерабочее время, специалистов нет на связи. Если нужно передать диалог специалисту, передай (handoff = true), но напиши клиенту, что специалист ответит в рабочее время${next ? ` (${next})` : ""}, и не обещай ответа раньше.\n</work_hours>`;
  }
  return out;
}

/**
 * Черновик ответа для оператора (диалог у него): оператор может вставить его, поправить и отправить сам.
 * Если в базе знаний нет нужного факта, ИИ оставляет место в квадратных скобках, например [цена].
 */
export async function draftReply(history, accountId = "api", chat = null) {
  const messages = toApiMessages(history.slice(-config.ai.history));
  if (!messages.length) return null;
  const system = `${systemPrompt(accountId)}${context(chat)}

<draft_task>
Сейчас клиенту отвечает живой оператор. Напиши черновик ответа на последние сообщения клиента, который оператор сможет поправить и отправить от своего имени.
Пиши от лица специалиста поддержки, коротко, как в мессенджере. Не выдумывай цены, сроки и факты: если их нет в базе знаний, оставь место в квадратных скобках, например [цена] или [время приезда].
Не пиши, что ты бот, и не предлагай позвать специалиста: оператор и есть специалист.
Верни только текст ответа, без пояснений и кавычек.
</draft_task>`;
  const { text } = await complete({ system, messages, json: false, tag: "draft", maxTokens: 1500 });
  return text.replace(/^["«]|["»]$/g, "").trim() || null;
}

// ---------- Голосовые и фото ----------

const MEDIA_PROMPT = {
  audio: "Расшифруй это голосовое сообщение клиента дословно, на языке оригинала. Верни только текст расшифровки, без пояснений. Если речи не слышно, верни пустую строку.",
  image:
    "Клиент техподдержки прислал это изображение. Опиши коротко (1–3 предложения), что на нём важно для поддержки. Если на нём есть текст (ошибка, экран, документ), перепиши этот текст дословно. Верни только описание, без вступлений.",
};

/**
 * Превращает голосовое в текст и описывает фото выбранным ИИ, чтобы бот мог ответить по существу.
 * Возвращает текст или null, если выбранный сервис этого не умеет (тогда бот видит только пометку «клиент прислал …»).
 */
export async function describeMedia({ kind, buffer, mime }) {
  const s = settings.get();
  if (!s.mediaAI || !buffer?.length) return null;
  const st = stats.media;
  st.calls++;
  const started = Date.now();
  try {
    const text = config.ai.mock ? mockMedia(kind) : await mediaRequest(kind, buffer, mime, s);
    st.latencies.push(Date.now() - started);
    if (st.latencies.length > 5000) st.latencies.shift();
    return text?.trim() || null;
  } catch (err) {
    st.errors++;
    log.warn("ai", `${kind === "audio" ? "Голосовое" : "Фото"}: ИИ не смог ${kind === "audio" ? "расшифровать" : "описать"} (${modelName()}): ${String(err.message ?? err).slice(0, 300)}`);
    return null;
  }
}

function mockMedia(kind) {
  return kind === "audio" ? "Здравствуйте, у меня после обновления не включается ноутбук, что делать?" : "Снимок экрана ноутбука с ошибкой «Boot device not found. Please install an operating system on your hard disk».";
}

async function mediaRequest(kind, buffer, mime, s) {
  const b64 = buffer.toString("base64");
  const cleanMime = String(mime || (kind === "audio" ? "audio/ogg" : "image/jpeg")).split(";")[0];
  if (s.aiProvider !== "openai") {
    // Claude понимает изображения, но не звук
    if (kind !== "image") return null;
    const r = await getClient().messages.create({
      model: config.ai.model,
      max_tokens: 1000,
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: cleanMime, data: b64 } }, { type: "text", text: MEDIA_PROMPT.image }] }],
    });
    return r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  }
  const base = (s.openaiBaseUrl || "").replace(/\/+$/, "");
  const headers = s.openaiApiKey ? { Authorization: `Bearer ${s.openaiApiKey}` } : {};
  const signal = AbortSignal.timeout(90_000);
  // Google Gemini: родной API понимает и голос (ogg), и фото
  if (/generativelanguage\.googleapis\.com/.test(base)) {
    const root = base.replace(/\/openai$/, "");
    const model = /^gemini-/.test(s.openaiModel) ? s.openaiModel : "gemini-flash-latest";
    const res = await fetch(`${root}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": s.openaiApiKey },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ inline_data: { mime_type: cleanMime, data: b64 } }, { text: MEDIA_PROMPT[kind] }] }] }),
      signal,
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    // Фото можно попробовать и через совместимый с OpenAI адрес (ниже); голос — нет
    if (kind === "audio") throw new Error(`${res.status} ${JSON.stringify(data.error ?? data).slice(0, 300)}`);
  }
  else if (kind === "audio") {
    // Сервисы с распознаванием речи в формате OpenAI (Groq, OpenAI): /audio/transcriptions
    const whisper = /groq\.com/.test(base) ? "whisper-large-v3-turbo" : /api\.openai\.com/.test(base) ? "whisper-1" : null;
    if (!whisper) return null;
    const form = new FormData();
    form.append("file", new Blob([buffer], { type: cleanMime }), "voice.ogg");
    form.append("model", whisper);
    const res = await fetch(`${base}/audio/transcriptions`, { method: "POST", headers, body: form, signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(data.error ?? data).slice(0, 300)}`);
    return data.text ?? "";
  }
  // Фото: модели с поддержкой изображений в формате OpenAI (OpenRouter, Groq, Ollama с vision-моделью)
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: s.openaiModel,
      max_tokens: 800,
      messages: [{ role: "user", content: [{ type: "text", text: MEDIA_PROMPT.image }, { type: "image_url", image_url: { url: `data:${cleanMime};base64,${b64}` } }] }],
    }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(data.error ?? data).slice(0, 300)}`);
  return (data.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
}

// ---------- Счётчики для нагрузочного теста и панели ----------

const emptyStats = () => ({ calls: 0, errors: 0, rateLimited: 0, inputTokens: 0, outputTokens: 0, latencies: [] });
const stats = { bot: emptyStats(), customer: emptyStats(), draft: emptyStats(), media: emptyStats() };

export function metrics() {
  const out = {};
  for (const [k, v] of Object.entries(stats)) {
    const l = [...v.latencies].sort((x, y) => x - y);
    const pct = (p) => (l.length ? l[Math.min(l.length - 1, Math.floor((p / 100) * l.length))] : 0);
    out[k] = { calls: v.calls, errors: v.errors, rateLimited: v.rateLimited, inputTokens: v.inputTokens, outputTokens: v.outputTokens, avgMs: l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : 0, p50Ms: pct(50), p95Ms: pct(95), maxMs: l.at(-1) ?? 0 };
  }
  return out;
}

export function resetMetrics() {
  for (const k of Object.keys(stats)) stats[k] = emptyStats();
}

/**
 * Один запрос к выбранному ИИ (Claude или OpenAI-совместимый).
 * json = true: ответ в формате {reply, handoff, handoff_reason}.
 * @returns {Promise<{text: string, refusal: boolean}>}
 */
export async function complete({ system, messages, json = false, tag = "bot", maxTokens = 4000 }) {
  const st = stats[tag] ?? (stats[tag] = emptyStats());
  const started = Date.now();
  st.calls++;
  try {
    const out = config.ai.mock
      ? mockComplete(messages, json, system)
      : settings.get().aiProvider === "openai" ? await openAICompatible(system, messages, json, maxTokens) : await claude(system, messages, json, maxTokens);
    st.inputTokens += out.inputTokens;
    st.outputTokens += out.outputTokens;
    st.latencies.push(Date.now() - started);
    if (st.latencies.length > 5000) st.latencies.shift();
    return out;
  } catch (err) {
    st.errors++;
    if (err instanceof Anthropic.RateLimitError || err.status === 429) st.rateLimited++;
    throw err;
  }
}

async function claude(system, messages, json, maxTokens) {
  const response = await getClient().beta.messages.create({
    model: config.ai.model,
    max_tokens: Math.max(maxTokens, 4000),
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    cache_control: { type: "ephemeral" },
    output_config: {
      effort: config.ai.effort,
      ...(json ? { format: { type: "json_schema", schema: OUTPUT_SCHEMA } } : {}),
    },
    system,
    messages,
  });
  const u = response.usage ?? {};
  return {
    text: response.content.filter((b) => b.type === "text").map((b) => b.text).join(""),
    refusal: response.stop_reason === "refusal",
    inputTokens: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    outputTokens: u.output_tokens ?? 0,
  };
}

/**
 * Любой сервис с API в формате OpenAI Chat Completions:
 * Google Gemini, OpenRouter, Groq, локальная Ollama, DeepSeek и т.д.
 * Правила (включая честный ответ на вопрос «вы бот?») те же, что и для Claude.
 */
async function openAICompatible(system, messages, json, maxTokens) {
  const s = settings.get();
  if (!s.openaiBaseUrl || !s.openaiModel) throw new Error("Не заданы адрес и модель ИИ в настройках");
  const url = `${s.openaiBaseUrl.replace(/\/+$/, "")}/chat/completions`;
  const headers = { "Content-Type": "application/json" };
  if (s.openaiApiKey) headers.Authorization = `Bearer ${s.openaiApiKey}`;

  const sys = json
    ? `${system}\n\nОтвечай строго одним JSON-объектом без пояснений, например: {"reply": "...", "handoff": false, "handoff_reason": "", "handoff_kind": "", "question": ""}`
    : system;
  let body = { model: s.openaiModel, messages: [{ role: "system", content: sys }, ...messages], temperature: json ? 0.4 : 0.9, max_tokens: maxTokens };
  const gemini = /googleapis\.com/.test(url) && /^gemini-/.test(s.openaiModel);
  // Быстрый режим: Gemini по умолчанию «размышляет» несколько секунд перед ответом; для поддержки это не нужно
  if (s.fastAI && gemini) body.reasoning_effort = "low";
  // Локальная модель (Ollama) на процессоре может думать минутами: ей даём больше времени
  const timeout = /\/\/(localhost|127\.0\.0\.1)[:/]/.test(url) ? 300_000 : AI_TIMEOUT_MS;
  const post = (b) =>
    fetch(url, { method: "POST", headers, body: JSON.stringify(b), signal: AbortSignal.timeout(timeout) }).catch((e) => {
      throw e?.name === "TimeoutError" ? new Error(`ИИ не ответил за ${timeout / 1000} с (timeout)`) : e;
    });
  const withFormat = (b) => (json ? { ...b, response_format: { type: "json_object" } } : b);
  let res = await post(withFormat(body));
  if (res.status === 400 && body.reasoning_effort) {
    // Модель не поддерживает настройку размышлений: без неё
    const { reasoning_effort, ...rest } = body;
    body = rest;
    res = await post(withFormat(body));
  }
  let format = json;
  if (json && res.status === 400) {
    // Некоторые модели не поддерживают response_format: пробуем без него
    format = false;
    res = await post(body);
  }
  const liteFallback = gemini && /flash/.test(s.openaiModel) && !/lite/.test(s.openaiModel);
  // Бесплатные тарифы часто отвечают 429 «слишком много запросов» или 503 «перегружено»: подождём и попробуем ещё до 2 раз.
  // Если Gemini перегружен (503), не ждём, а сразу переходим на облегчённую модель
  for (let attempt = 0; (res.status === 429 || (res.status === 503 && !liteFallback)) && attempt < 2; attempt++) {
    const wait = Math.min(Number(res.headers.get("retry-after")) * 1000 || (attempt + 1) * 2000, 15000);
    await new Promise((r) => setTimeout(r, wait));
    res = await post(format ? withFormat(body) : body);
  }
  // Gemini часто перегружен: пробуем облегчённую модель
  if (res.status === 503 && liteFallback) {
    const lite = "gemini-flash-lite-latest"; // псевдоним Google, всегда указывает на актуальную облегчённую модель
    log.warn("ai", `${s.openaiModel} перегружена, пробуем ${lite}`);
    res = await post({ ...(format ? withFormat(body) : body), model: lite });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = Array.isArray(data) ? data[0]?.error : data.error; // Gemini отдаёт ошибку массивом
    const err = new Error(`${res.status} ${typeof e?.message === "string" ? e.message : JSON.stringify(e ?? data)}`.slice(0, 400));
    err.status = res.status;
    throw err;
  }
  const text = (data.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (json && data.choices?.[0]?.finish_reason === "length") {
    // Ответ оборвался на середине: такой текст клиенту отправлять нельзя
    throw new Error(`Ответ ИИ обрезан по длине (finish_reason: length): ${text.slice(0, 120)}`);
  }
  if (!text) {
    // Пустой ответ считаем ошибкой, чтобы причина была видна в панели, а не «передано без причины»
    const finish = data.choices?.[0]?.finish_reason;
    throw new Error(`ИИ вернул пустой ответ${finish ? ` (finish_reason: ${finish})` : ""}: ${JSON.stringify(data).slice(0, 300)}`);
  }
  return {
    text,
    refusal: false,
    inputTokens: data.usage?.prompt_tokens ?? 0,
    outputTokens: data.usage?.completion_tokens ?? 0,
  };
}

/** Модели попроще иногда оборачивают JSON в текст или ```: достаём объект, а если не вышло, берём текст как ответ. */
export function parseLooseJson(text) {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const match = clean.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const o = JSON.parse(match[0]);
      if (typeof o.reply === "string") {
        return { reply: o.reply, handoff: o.handoff === true || o.handoff === "true", handoff_reason: String(o.handoff_reason ?? ""), handoff_kind: String(o.handoff_kind ?? ""), question: String(o.question ?? "") };
      }
    } catch {
      // ниже
    }
  }
  const plain = clean.replace(/```[a-z]*|```/g, "").trim();
  if (/^\{/.test(plain) || /"reply"\s*:/.test(plain)) {
    // Похоже на испорченный JSON: достаём текст ответа, если он целый, иначе считаем ошибкой (клиенту не уходит мусор)
    const m = plain.match(/"reply"\s*:\s*"((?:\\.|[^"\\])*)"/);
    if (m) {
      let reply;
      try { reply = JSON.parse(`"${m[1]}"`); } catch { reply = m[1]; }
      if (reply.trim()) return { reply, handoff: /"handoff"\s*:\s*true/.test(plain), handoff_reason: "" };
    }
    throw new Error(`ИИ вернул неполный ответ: ${plain.slice(0, 120)}`);
  }
  return { reply: plain, handoff: false, handoff_reason: "" };
}

const MOCK_CUSTOMER = ["Здравствуйте, у меня не работает интернет", "Роутер перезагрузил, не помогло", "А когда починят?", "Вы вообще человек?", "Спасибо", "Как сменить пароль?"];

function mockComplete(messages, json, system = "") {
  if (!json && /<draft_task>/.test(system)) {
    const last = String(messages.at(-1)?.content ?? "");
    const text = /стоит|цен|сколько/i.test(last)
      ? "Выезд мастера по городу — [цена], диагностика бесплатно при ремонте. Когда вам удобно: сегодня после 15:00 или завтра утром?"
      : "Здравствуйте! Я специалист поддержки, уже смотрю ваш вопрос. Подскажите, пожалуйста, [уточнение].";
    return { text, refusal: false, inputTokens: 0, outputTokens: 0 };
  }
  const hint = /Указание оператора \(клиенту[^:]*: (.*)/.exec(system)?.[1];
  if (json && hint) return { text: JSON.stringify({ reply: `Конечно! ${hint.charAt(0).toUpperCase()}${hint.slice(1)}.`, handoff: false }), refusal: false, inputTokens: 0, outputTokens: 0 };
  const last = String(messages.at(-1)?.content ?? "");
  const text = json ? JSON.stringify(mockReply(last)) : MOCK_CUSTOMER[Math.floor(Math.random() * MOCK_CUSTOMER.length)];
  return { text, refusal: false, inputTokens: 0, outputTokens: 0 };
}

/** Заглушка для локального теста без ключа API. */
function mockReply(lastText) {
  const t = lastText.toLowerCase();
  if (/(стоит|цена|сколько|суббот|гарант)/.test(t)) {
    const q = lastText.split("\n").at(-1).trim();
    return { reply: "Уточню этот вопрос у специалиста, он ответит вам здесь в ближайшее время.", handoff: true, handoff_reason: "Нет ответа в базе знаний", handoff_kind: "no_info", question: q.charAt(0).toUpperCase() + q.slice(1) };
  }
  if (/(человек|оператор|(^|[\s,.!?])бот|робот)/.test(t)) {
    return {
      reply: "Я виртуальный ассистент компании. Могу позвать живого специалиста, если хотите.",
      handoff: /(человек|оператор)/.test(t),
      handoff_reason: /(человек|оператор)/.test(t) ? "Клиент просит человека" : "",
      handoff_kind: /(человек|оператор)/.test(t) ? "asked_human" : "",
    };
  }
  return { reply: `Понял вас. Уточните, пожалуйста, детали: «${lastText.slice(0, 60)}»`, handoff: false, handoff_reason: "" };
}

/** Проверка настроек ИИ из панели: короткий запрос, понятный результат. */
export async function testAI() {
  const started = Date.now();
  try {
    const { text } = await complete({
      system: "Ты проверяешь подключение. Ответь одним коротким предложением на русском.",
      messages: [{ role: "user", content: "Скажи, что подключение работает." }],
      tag: "test",
      maxTokens: 300,
    });
    const ms = Date.now() - started;
    log.info("ai", `Проверка ИИ: работает, ответ за ${(ms / 1000).toFixed(1)} с`);
    return { ok: true, ms, text: text.slice(0, 300) };
  } catch (err) {
    const message = String(err.message ?? err).slice(0, 400);
    log.error("ai", `Проверка ИИ не прошла: ${message}`);
    return { ok: false, ms: Date.now() - started, error: message, hint: explainAIError(message) };
  }
}

/** Человеческое объяснение частых ошибок ИИ. */
export function explainAIError(m) {
  if (/no longer available|not found|404/i.test(m)) return "Такой модели нет или она отключена для новых ключей. Выберите другую модель.";
  if (/401|403|API key|unauthor|permission|invalid.*key/i.test(m)) return "Ключ не подошёл. Проверьте, что он скопирован полностью и выдан именно этим сервисом.";
  if (/429|quota|rate/i.test(m)) return "Превышен лимит бесплатного тарифа. Подождите или выберите другую модель.";
  if (/503|overload|high demand|unavailable/i.test(m)) return "Сервис перегружен. Обычно это временно; можно выбрать другую модель.";
  if (/location|region|country/i.test(m)) return "Сервис недоступен из вашей страны.";
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|timeout/i.test(m)) return "Нет связи с сервисом. Проверьте интернет и адрес API.";
  return "";
}

// ---------- Список моделей по ключу ----------

const NOT_CHAT = /embed|tts|image|audio|whisper|transcri|speech|moderation|guard|realtime|live|native-audio|veo|imagen|lyria|aqa|robotics|computer-use|omni|-exp-|learnlm/i;

/** Какую модель предложить по умолчанию из списка. */
function recommend(base, ids) {
  if (/googleapis\.com/.test(base)) {
    const ver = (id) => Number((id.match(/^gemini-([\d.]+)-flash$/) || [])[1] || 0);
    const stable = ids.filter((id) => ver(id) > 0).sort((a, b) => ver(b) - ver(a));
    return stable[0] || ids.find((id) => id === "gemini-flash-latest") || ids[0];
  }
  if (/groq\.com/.test(base)) return ids.find((id) => id === "llama-3.3-70b-versatile") || ids[0];
  if (/openrouter\.ai/.test(base)) return ids.find((id) => id.endsWith(":free")) || ids[0];
  return ids[0];
}

/**
 * Модели, доступные по этому ключу (OpenAI-совместимый метод GET /models).
 * Сохранённый ключ используется, только если адрес совпадает с сохранённым: на чужой адрес он не уходит.
 */
export async function listModels({ baseUrl, apiKey } = {}) {
  const s = settings.get();
  const base = String(baseUrl || s.openaiBaseUrl || "").trim().replace(/\/+$/, "");
  if (!base) return { ok: false, error: "Не задан адрес API" };
  const key = String(apiKey || "").trim() || (base === s.openaiBaseUrl.replace(/\/+$/, "") ? s.openaiApiKey : "");
  try {
    const res = await fetch(`${base}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(20000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = Array.isArray(data) ? data[0]?.error : data.error;
      const message = `${res.status} ${typeof e?.message === "string" ? e.message : JSON.stringify(e ?? data)}`.slice(0, 300);
      log.warn("ai", `Список моделей не получен: ${message}`);
      return { ok: false, error: message, hint: explainAIError(message) };
    }
    let models = (data.data ?? data.models ?? [])
      .map((m) => ({ id: String(m.id ?? m.name ?? "").replace(/^models\//, ""), free: /:free$/.test(m.id ?? "") || (m.pricing && Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0) }))
      .filter((m) => m.id && !NOT_CHAT.test(m.id));
    if (/googleapis\.com/.test(base)) {
      // только текстовые Gemini/Gemma; серия 2.x отключена Google для новых ключей
      models = models.filter((m) => /^(gemini|gemma)-/.test(m.id) && !/^gemini-2\.|nano-banana|-tts|-image/.test(m.id));
    }
    const openrouter = /openrouter\.ai/.test(base);
    if (openrouter) models = models.filter((m) => m.free); // сотни платных моделей: показываем только бесплатные
    models.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true })).reverse();
    const ids = models.map((m) => m.id);
    const recommended = recommend(base, ids);
    log.info("ai", `Получен список моделей: ${ids.length}, рекомендуем ${recommended || "—"}`);
    return { ok: true, models: models.map((m) => ({ ...m, recommended: m.id === recommended })), recommended, onlyFree: openrouter };
  } catch (err) {
    const message = String(err.message ?? err);
    log.warn("ai", `Список моделей не получен: ${message}`);
    return { ok: false, error: message, hint: explainAIError(message) };
  }
}
