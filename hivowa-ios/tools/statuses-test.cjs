// Свои статусы и рассылка «По статусу» на iPhone, на макете (tools/serve.cjs): набор один на все аккаунты,
// «Входящие» берут его названия, рассылка берёт людей из чатов с меткой или статусом.
// Запуск: NODE_PATH=$(npm root -g) node tools/statuses-test.cjs  (SHOT_DIR=… для снимков)
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8794;
let failed = 0;
const check = (n, ok, got) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok ? "" : " — " + JSON.stringify(got))); if (!ok) failed++; };

function seed() {
  if (location.pathname !== "/" || window.top !== window || localStorage.getItem("hv.shell")) return;
  localStorage.setItem("hv.shell", JSON.stringify({
    accounts: [{ id: "a1", name: "Работа", color: "#e0533d" }, { id: "a2", name: "Магазин", color: "#2f9e6e" }], active: "a1", maxAwake: 3,
    repeat: { enabled: false, enabledAt: 1, delayHours: 24, mode: "same", customText: "", nightHold: false, nightFrom: 21, nightTo: 9, dailyLimit: 30 }, waiting: {}, unread: {}, journal: [],
  }));
  localStorage.setItem("hv:a1:hv-meta-v1", JSON.stringify({
    labels: [{ name: "Опт", color: "#1e88e5" }],
    chats: { "79120000002@c.us": { name: "Алексей К.", status: "work", labels: ["Опт"], note: "" }, "79120000005@c.us": { name: "Марина Л.", status: "wait", labels: [], note: "" },
      "111222333444555@lid": { name: "Вера", status: "work", labels: [], note: "", tel: "79120000099" }, "999222333444555@lid": { name: "Без номера", status: "work", labels: [], note: "" } },
  }));
}
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, "serve.cjs"), String(PORT)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 700));
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOT_DIR ? 2 : 1, locale: "ru-RU" })).newPage();
    const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.addInitScript(seed);
    await p.goto(`http://localhost:${PORT}/`);
    const pageOf = async (id) => { for (let i = 0; i < 40; i++) { for (const f of p.frames()) if (await f.evaluate((x) => window.__hvAccount === x && !!window.__hvMeta, id).catch(() => false)) return f; await p.waitForTimeout(200); } };
    const f = await pageOf("a1");
    check("страница аккаунта загружена", !!f);
    const next = [{ id: "new", name: "Лид", color: "#1e88e5" }, { id: "work", name: "Считаем", color: "#f57c00" }, { id: "wait", name: "Думает", color: "#8e24aa" }, { id: "done", name: "Готово", color: "#00a884" }];
    // то же, что «Сохранить» в «Изменить статусы»
    await p.evaluate((l) => window.__hvHost.statuses(l, Date.now()), next);
    await p.waitForTimeout(500);
    const names = (fr) => fr.evaluate(() => (window.__hvMeta().statuses || []).map((s) => s.name).join());
    check("открытый аккаунт взял набор", (await names(f)) === "Лид,Считаем,Думает,Готово", await names(f));
    await p.evaluate(() => { const s = document.querySelector('[data-acc="a2"], [data-id="a2"], #strip button:nth-of-type(2)'); if (s) s.click(); });
    const g = await pageOf("a2");
    check("второй аккаунт берёт его при запуске", !!g && (await names(g)) === "Лид,Считаем,Думает,Готово", g && await names(g));
    const lines = await p.evaluate(() => { window.__hvShell.openSheet("bcast"); return window.__hvShell.ext.bcast.render(); });
    check("рассылка открывается", /Отправка/.test(lines));
    await p.locator('[data-bc-tab="list"]').click();
    const chips = await p.locator("#bcPeople .chip").allTextContents();
    check("фишки: все свои статусы и метки", chips.join("|") === "Все 3|Лид 0|Считаем 2|Думает 1|Готово 0|# Опт 1", chips);
    const meta = await p.evaluate(() => ["a1", "a2"].map((i) => { const k = "hv:" + i + ":hv-meta-v1", v = localStorage.getItem(k); localStorage.removeItem(k); return v; }));
    const empty = await p.evaluate(() => window.__hvShell.ext.bcast.render());
    check("без отмеченных чатов: фишки статусов и подсказка", /Лид/.test(empty) && /bc-sts/.test(empty) && /Пока ни у одного чата нет статуса/.test(empty));
    await p.evaluate((m) => ["a1", "a2"].forEach((i, n) => { if (m[n]) localStorage.setItem("hv:" + i + ":hv-meta-v1", m[n]); }), meta);
    check("чат без номера назван", /Без номера телефона: 1/.test(await p.locator("#bcPeople").innerText()));
    await p.locator("#bcImport").fill("+79120000077, Своё поле");
    await p.locator('[data-f="s:work"]').click();
    check("под статусом только его люди, @lid с номером тоже", (await p.locator(".bc-person b").allTextContents()).join() === "Алексей К.,Вера", await p.locator(".bc-person b").allTextContents());
    await p.locator("#bcPplQ").click();
    await p.keyboard.type("вер");
    check("поиск по имени, поле держит фокус", (await p.locator(".bc-person b").allTextContents()).join() === "Вера" && (await p.evaluate(() => document.activeElement.id)) === "bcPplQ");
    await p.locator("#bcPplQ").fill("0002");
    check("поиск по номеру", (await p.locator(".bc-person b").allTextContents()).join() === "Алексей К.");
    await p.locator("#bcPplQ").fill("");
    await p.locator(".bc-person input").first().check();
    check("счёт отмеченных", /\(1\)/.test(await p.locator('[data-bc="addpicked"]').innerText()));
    await p.locator('[data-bc="pickall"]').click();
    check("поле номеров не стёрлось", (await p.locator("#bcImport").inputValue()) === "+79120000077, Своё поле");
    if (process.env.SHOT_DIR) await p.screenshot({ path: path.join(process.env.SHOT_DIR, "bcast-people.png") });
    await p.locator('[data-bc="addpicked"]').click();
    check("люди в очереди", (await p.evaluate(() => window.__hvBc.state().list.map((x) => x.phone + x.name + x.status).join())) === "79120000002Алексей К.pending,79120000099Вераpending", await p.evaluate(() => window.__hvBc.state().list));
    check("второй раз их не отметить", (await p.locator(".bc-person.off input:disabled").count()) === 2);
    await p.evaluate(() => { const B = window.__hvBc.state(); B.list = []; B.done["79120000002"] = 1; window.__hvShell.renderSheet(); });
    check("кому уже писали, тех не отметить", /уже писали/.test(await p.locator(".bc-person.off").innerText()));
    await p.evaluate(() => {
      const w = document.querySelector('iframe[name="hv:a1"]').contentWindow;
      w.__hvOwnNumber = "79990001001"; w.__hvOwnName = "Нина <b>";
      window.__hvShell.openSheet("settings");
    });
    const own = await p.textContent("#sheet");
    check("свой номер и имя из профиля WhatsApp под подписью", own.includes("+7 999 000-10-01") && own.includes("В WhatsApp: Нина <b>"), own.slice(0, 200));
    if (process.env.SHOT_DIR) await p.waitForTimeout(600), await p.screenshot({ path: path.join(process.env.SHOT_DIR, "number.png") });
    check("нет ошибок на странице", !errs.length, errs);
  } finally { await b.close(); srv.kill(); }
  process.exit(failed ? 1 : 0);
})();
