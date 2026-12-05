// Статистика для панели и «Вопросы без ответа» для пополнения базы знаний.
import * as db from "./db.js";

// ---------- Вопросы без ответа ----------

const STOP = new Set("а в во и или к как ли мне можно на не ну о об от по пожалуйста при с скажите со у уже что это вы вас ваш ваши есть да нет же бы ли подскажите здравствуйте добрый день".split(" "));

/** Ключевые слова вопроса: без знаков, коротких и служебных слов, с обрезанными окончаниями. */
function words(text) {
  return new Set(
    String(text)
      .toLowerCase()
      .replace(/ё/g, "е")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 2 && !STOP.has(w))
      .map((w) => w.slice(0, 5))
  );
}

function similar(a, b) {
  if (!a.size || !b.size) return false;
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  return common / Math.min(a.size, b.size) >= 0.6 && common >= Math.min(2, a.size, b.size);
}

/** Похожие вопросы собираем в одну строку, самые частые сверху. */
export function gapGroups() {
  const groups = [];
  for (const g of db.openGaps()) {
    const w = words(g.question);
    const hit = groups.find((x) => similar(x.words, w));
    if (hit) {
      hit.items.push(g);
      for (const x of w) hit.words.add(x);
    } else groups.push({ words: w, items: [g] });
  }
  return groups
    .map(({ items }) => {
      const answered = items.filter((i) => i.answer && i.answered_at > 0).sort((a, b) => b.answered_at - a.answered_at);
      const names = [...new Set(items.map((i) => i.name).filter(Boolean))];
      return {
        ids: items.map((i) => i.id),
        question: items.at(-1).question, // самая ранняя формулировка обычно самая общая
        variants: [...new Set(items.map((i) => i.question))].slice(0, 5),
        count: items.length,
        last: Math.max(...items.map((i) => i.created_at)),
        names: names.slice(0, 3),
        moreNames: Math.max(0, names.length - 3),
        answer: answered[0]?.answer ?? null,
        answeredAt: answered[0]?.answered_at ?? null,
      };
    })
    .sort((a, b) => b.count - a.count || b.last - a.last);
}

// ---------- Статистика ----------

const KIND_TEXT = {
  no_info: "Нет ответа в базе знаний",
  asked_human: "Клиент просит человека",
  complaint: "Жалоба или недовольство",
  sensitive: "Деньги, возврат, аккаунт",
  media: "Голосовое, фото или файл",
  error: "Ошибка ИИ или отправки",
  other: "Другое",
};

function dayStart(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Обращение — диалог с клиентом за один день. «Бот решил сам» — в этот день не было ни передачи оператору, ни ответа оператора.
 * Первый ответ — от первого сообщения клиента (после ответа нам) до ответа бота или оператора.
 */
export function stats(days = 7) {
  const today = dayStart(Date.now());
  const from = days <= 1 ? today : today - (days - 1) * 864e5;
  const prevFrom = from - (days <= 1 ? 1 : days) * 864e5;
  const cur = period(from, Date.now());
  const prev = period(prevFrom, from);
  return { days, from, ...cur, prev: { requests: prev.requests, selfRate: prev.selfRate } };
}

function period(from, to) {
  const msgs = db.messagesSince(from).filter((m) => m.created_at < to);
  const hand = db.handoffsSince(from).filter((h) => h.created_at < to);
  const convs = new Map(); // wa_id|день → { day, human }
  const firstWaits = [];
  let waitingFor = null;
  let chat = null;
  for (const m of msgs) {
    if (m.wa_id !== chat) {
      chat = m.wa_id;
      waitingFor = null;
    }
    const key = `${m.wa_id}|${dayStart(m.created_at)}`;
    if (m.role === "customer") {
      if (!convs.has(key)) convs.set(key, { day: dayStart(m.created_at), human: false });
      if (waitingFor === null) waitingFor = m.created_at;
    } else {
      if (m.role === "operator" && convs.has(key)) convs.get(key).human = true;
      if (waitingFor !== null) {
        const d = m.created_at - waitingFor;
        if (d >= 0 && d < 12 * 3600_000) firstWaits.push(d);
        waitingFor = null;
      }
    }
  }
  for (const h of hand) {
    const c = convs.get(`${h.wa_id}|${dayStart(h.created_at)}`);
    if (c) c.human = true;
  }
  const byDay = new Map();
  for (let d = dayStart(from); d < to; d += 864e5) byDay.set(dayStart(d), { day: dayStart(d), bot: 0, human: 0 });
  for (const c of convs.values()) {
    const b = byDay.get(c.day);
    if (b) b[c.human ? "human" : "bot"]++;
  }
  const requests = convs.size;
  const self = [...convs.values()].filter((c) => !c.human).length;
  const waits = hand.filter((h) => h.answered_at > 0).map((h) => h.answered_at - h.created_at).filter((d) => d >= 0);
  const reasons = {};
  for (const h of hand) reasons[h.kind] = (reasons[h.kind] ?? 0) + 1;
  return {
    requests,
    selfRate: requests ? self / requests : null,
    firstReplyMs: firstWaits.length ? median(firstWaits) : null,
    handoffs: hand.length,
    operatorWaitMs: waits.length ? median(waits) : null,
    longWaits: waits.filter((d) => d > 3600_000).length,
    unanswered: hand.filter((h) => h.answered_at == null).length,
    days: [...byDay.values()],
    reasons: Object.entries(reasons)
      .map(([kind, n]) => ({ kind, text: KIND_TEXT[kind] ?? kind, n }))
      .sort((a, b) => b.n - a.n),
  };
}

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}
