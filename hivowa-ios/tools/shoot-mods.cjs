// Рендеры модулей (ИИ-ответы, ночной автоответ, шаблоны, рассылка, «Входящие», метки) на макете:
// node tools/shoot-mods.cjs  (снимки в tools/out/mods/)
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const OUT = path.join(__dirname, "out", "mods");
const PORT = 8791;
const H = 3600000;
fs.mkdirSync(OUT, { recursive: true });

function seed(H) {
  if (location.pathname !== "/" || window.top !== window || localStorage.getItem("hv.shell")) return;
  const now = Date.now();
  localStorage.setItem("hv.shell", JSON.stringify({
    accounts: [
      { id: "a1", name: "Работа", color: "#e0533d", repeatOn: true, repeatOnAt: 1 },
      { id: "a2", name: "Магазин", color: "#2f9e6e", repeatOn: true, repeatOnAt: 1 },
      { id: "a3", name: "Личный", color: "#3a8ee6", repeatOn: false, repeatOnAt: 0 },
    ],
    active: "a1", maxAwake: 3,
    repeat: { enabled: true, enabledAt: 1, delayHours: 24, mode: "same", customText: "", nightHold: false, nightFrom: 21, nightTo: 9, dailyLimit: 30 },
    waiting: {}, unread: {}, journal: [],
  }));
  localStorage.setItem("hv.ai", JSON.stringify({
    key: "AIzaSyD3x4mpl3-k3y-f0r-r3nd3r5_abcdefg",
    cfg: { enabled: true, provider: "gemini", base: "", model: "gemini-3.5-flash", pause: 0, limit: 100, accounts: { a1: true, a2: true },
      persona: "Вы — Анна, менеджер магазина «Сад и дом». Пишете на «вы», дружелюбно и по делу.",
      knowledge: "Доставка по Москве — 400 ₽, в область (Подольск, Химки) — 500 ₽, от 5000 ₽ бесплатно. Привозим пн–сб с 10 до 20.\nСаженцы яблони — от 890 ₽, груши — от 990 ₽.\nМагазин: ул. Садовая, 12, ежедневно 9–21.",
      handoff: "Сейчас подключу специалиста, он ответит вам в этом чате." },
    chats: { a2: { "79120000013@c.us": { name: "Кафе «Терраса»", stopped: "просит перенести оплату", bot: [], known: [], seenAt: now - 3 * H, repliedAt: now - 3 * H } } },
    journal: [
      { ts: now - 3 * H, acc: "a2", name: "Кафе «Терраса»", text: "Сейчас подключу специалиста, он ответит вам в этом чате.", result: "handoff", note: "просит перенести оплату" },
      { ts: now - 5 * H, acc: "a2", name: "Дмитрий", text: "Да, саженцы груши есть, от 990 ₽. Привезти в субботу?", result: "sent", note: "" },
      { ts: now - 6 * H, acc: "a1", name: "Наталья", text: "", result: "operator", note: "Вы ответили в этом чате сами — бот молчит здесь 60 мин" },
    ],
    night: { enabled: true, from: "19:00", to: "09:00", away: 10, text: "Здравствуйте! Спасибо за сообщение. Сейчас нерабочее время — менеджер ответит вам после {до}.", accounts: { a1: true, a2: true }, texts: {} },
  }));
  localStorage.setItem("hv.tpl", JSON.stringify([
    { title: "привет", text: "Здравствуйте, {имя}! Спасибо, что написали в «Сад и дом». Чем могу помочь?" },
    { title: "доставка", text: "Доставка по Москве — 400 ₽, в область — 500 ₽, от 5000 ₽ бесплатно. Привозим пн–сб с 10 до 20." },
    { title: "реквизиты", text: "ИП Иванова А. С., ИНН 770000000000, р/с 40802810000000000000" },
  ]));
  const names = ["Анна", "Ерлан", "Ольга", "", "Марат", "Светлана", "Игорь", "", "Айгерим", "Виктор", "Татьяна", "Денис"];
  const list = [];
  for (let i = 0; i < 46; i++) {
    const st = i < 3 ? "sent" : i === 3 ? "not_found" : "pending";
    list.push({ phone: "7900" + String(1234500 + i * 37).padStart(7, "0"), name: names[i % names.length], status: st, acc: i < 4 ? (i % 2 ? "a2" : "a1") : undefined, at: i < 4 ? now - (4 - i) * 40 * 60000 : undefined, note: st === "not_found" ? "номера нет в WhatsApp" : "" });
  }
  localStorage.setItem("hv.bcast", JSON.stringify({
    text: "Здравствуйте, {имя|друзья}! Это «Сад и дом» 🌱 Пришли **саженцы яблони и груши** — новая партия. Напишите «да», и пришлём прайс.\n---\n{имя|Здравствуйте}, добрый день! Новая партия саженцев уже в магазине: яблони, груши, вишня. Прислать __прайс__?",
    list, accounts: ["a1", "a2"], phase: "trial_done", trialLeft: 0, done: {}, log: { a1: [now - 40 * 60000], a2: [now - 80 * 60000] }, next: { a1: now + 22 * 60000, a2: now + 9 * 60000 },
  }));
  localStorage.setItem("hv:a1:hv-meta-v1", JSON.stringify({
    labels: [{ name: "Опт", color: "#1e88e5" }, { name: "Доставка", color: "#f57c00" }],
    chats: {
      "79120000002@c.us": { name: "Алексей К.", status: "work", labels: ["Доставка"], note: "Хочет 30 саженцев яблони, перезвонить в пятницу" },
      "79120000005@c.us": { name: "Марина Л.", status: "wait", labels: ["Опт"], note: "" },
    },
  }));
}

// «Функции» в нижней капсуле → пункт меню
const feature = async (p, act) => {
  await p.click("#tabs [data-act=features]");
  await p.click(`#fmenu [data-k=${act}]`);
  await p.waitForTimeout(350);
};

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, "serve.cjs"), String(PORT)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 500));
  const b = await chromium.launch();
  const checks = [];
  const shot = async (p, name) => { await p.waitForTimeout(250); await p.screenshot({ path: `${OUT}/${name}.png` }); };
  try {
    for (const dark of [false, true]) {
      const sfx = dark ? "dark" : "light";
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
      const p = await ctx.newPage();
      p.on("pageerror", (e) => console.log("ERR", e.message));
      p.on("dialog", (d) => d.accept());
      await p.addInitScript(seed, H);
      await p.goto(`http://localhost:${PORT}/`);
      await p.waitForTimeout(1500);
      const fr = p.frame({ name: "hv:a1" });
      // бот отвечает Алексею: ждём проход ИИ
      await p.waitForTimeout(5000);
      if (!dark) checks.push(["ai sent", JSON.stringify(await fr.evaluate(() => window.__sent))]);
      await shot(p, `10-tabs-${sfx}`);
      await feature(p, "ai");
      await shot(p, `11-ai-settings-${sfx}`);
      await p.evaluate(() => document.querySelector(".sh-body").scrollTo(0, 620));
      await shot(p, `12-ai-answer-${sfx}`);
      await p.click("[data-ai-tab=chats]");
      await shot(p, `13-ai-chats-${sfx}`);
      await p.click("[data-ai-tab=journal]");
      await shot(p, `14-ai-journal-${sfx}`);
      await p.click("#tabs [data-act=settings]");
      await shot(p, `15-settings-${sfx}`);
      await p.click("[data-open=sort]");
      await shot(p, `24-sort-${sfx}`);
      await p.click("#tabs [data-act=settings]");
      await p.click("[data-open=ai]");
      await p.click("[data-ai-mode=plain]");
      await shot(p, `16-night-${sfx}`);
      await p.click("#tabs [data-act=settings]");
      await p.click("[data-open=tpl]");
      await shot(p, `17-templates-${sfx}`);
      await feature(p, "bcast");
      await shot(p, `18-broadcast-${sfx}`);
      await p.click("[data-bc-tab=list]");
      await shot(p, `19-broadcast-list-${sfx}`);
      await p.click("[data-bc-tab=setup]");
      await shot(p, `20-broadcast-text-${sfx}`);
      await feature(p, "inbox");
      await p.waitForTimeout(400);
      await shot(p, `21-inbox-${sfx}`);
      // из «Входящих» в чат: полоса статуса и меток, нижняя панель спрятана
      await p.click("[data-in-key='79120000002@c.us']");
      await p.waitForTimeout(900);
      await shot(p, `22-chat-labels-${sfx}`);
      if (!dark) checks.push(["tabs hidden in chat", await p.evaluate(() => getComputedStyle(document.getElementById("tabs")).display)]);
      // шаблоны: «/» в поле сообщения
      await fr.click("footer [contenteditable]");
      await fr.evaluate(() => { const f = document.querySelector("footer [contenteditable]"); f.focus(); document.execCommand("insertText", false, "/"); f.dispatchEvent(new InputEvent("input", { bubbles: true, data: "/" })); });
      await p.waitForTimeout(400);
      await shot(p, `23-chat-templates-${sfx}`);
      if (!dark) {
        // рассылка: продолжить и отправить одно сообщение
        await fr.evaluate(() => { const f = document.querySelector("footer [contenteditable]"); f.textContent = ""; });
        await p.evaluate(() => { const B = window.__hvBc.state(); B.next = {}; B.log = {}; B.phase = "running"; });
        await p.evaluate(() => window.__hvBc.tick());
        await p.waitForTimeout(800);
        const st = await p.evaluate(() => window.__hvBc.state().list.slice(4, 6).map((x) => x.status + ":" + x.acc));
        checks.push(["broadcast step", JSON.stringify(st)]);
        checks.push(["sent (a1)", JSON.stringify(await fr.evaluate(() => window.__sent.slice(-1)))]);
        // защиты мультиаккаунта: куки страницы раздельные, уведомление другого аккаунта — баннер
        await p.click("[data-id=a2]");
        await p.waitForTimeout(1500);
        const f2 = p.frame({ name: "hv:a2" });
        await fr.evaluate(() => { document.cookie = "wa_x=one; path=/"; });
        await f2.evaluate(() => { document.cookie = "wa_x=two; path=/"; });
        checks.push(["cookies a1|a2|real", [await fr.evaluate(() => document.cookie), await f2.evaluate(() => document.cookie), await p.evaluate(() => document.cookie)].join(" | ")]);
        await fr.evaluate(() => new Notification("Алексей К.", { body: "А можно в субботу?" }));
        await p.waitForTimeout(300);
        await p.screenshot({ path: `${OUT}/25-banner-light.png` });
        checks.push(["banner", await p.evaluate(() => !document.getElementById("banner").hidden && document.getElementById("banner").textContent)]);
        await p.click("#banner");
        await p.waitForTimeout(600);
        checks.push(["banner → account", await p.evaluate(() => document.querySelector(".tile.on").dataset.id)]);
        // «Только личные сообщения»: в заголовке только личные чаты (в макете a2: 2 личных непрочитанных)
        const pa = await p.evaluate(() => { const a = window.__hvShell.acc("a2"); a.personalOnly = true; return true; });
        await f2.evaluate(() => { window.__hvPersonalSet(true); document.title = "(5) WhatsApp"; });
        checks.push(["personal title", await f2.evaluate(() => document.title)]);
        const bk = await p.evaluate(() => window.__hvShell.backupData());
        checks.push(["backup", JSON.stringify({ app: bk.app, accounts: bk.accounts.map((a) => a.id + (a.personal_only ? "*" : "")), tpl: bk.templates.length, meta: Object.keys(bk.meta), key: JSON.stringify(bk).includes("AIza") })]);
        checks.push(["restore bad", await p.evaluate(() => window.__hvShell.restore({ app: "x" }))]);
        checks.push(["detect", JSON.stringify(await p.evaluate(() => ["sk-ant-api03-xyz", "AIzaSyABC123456", "gsk_abcdefgh", "sk-proj-abc12345", "sk-0123456789abcdef0123456789abcdef"].map((k) => window.__hvAi.detect(k)[0])))]);
        checks.push(["parseLoose", JSON.stringify(await p.evaluate(() => [window.__hvAi.parseLoose('Вот: {"reply":"Да","handoff":false}'), window.__hvAi.parseLoose("Просто текст")]))]);
        checks.push(["toWa", await p.evaluate(() => window.__hvBc.toWa(window.__hvBc.render("Привет, **{имя}**! __Скидка__ ~~10~~", "")))]);
        checks.push(["phones", JSON.stringify(await p.evaluate(() => ["8 (900) 123-45-67", "+7 701 123 45 67", "9001234567", "123"].map(window.__hvBc.phoneOf)))]);
      }
      await ctx.close();
    }
  } finally {
    await b.close();
    srv.kill();
  }
  for (const [k, v] of checks) console.log(k + ":", v);
})();
