// Фото и файлы в рассылке на iPhone, на макете (tools/serve.cjs): добавление, набор текста, выбор фото,
// и что именно уходит на страницу аккаунта. Запуск: NODE_PATH=$(npm root -g) node tools/bcast-files-test.cjs
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8796;
let failed = 0;
const check = (n, ok, got) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok ? "" : " — " + JSON.stringify(got))); if (!ok) failed++; };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGNoAAMGCAUAKg4GARWeQtcAAAAASUVORK5CYII=", "base64");
const shot = (p, n) => process.env.SHOT_DIR && p.screenshot({ path: path.join(process.env.SHOT_DIR, n + ".png") });

function seed() {
  if (window.top !== window || localStorage.getItem("hv.shell")) return;
  localStorage.setItem("hv.shell", JSON.stringify({ accounts: [{ id: "a1", name: "Работа", color: "#e0533d" }], active: "a1", maxAwake: 3, waiting: {}, unread: {}, journal: [] }));
  localStorage.setItem("hv.bcast", JSON.stringify({ text: "Здравствуйте, {имя}!\n---\nДобрый день, {имя}!", accounts: ["a1"], list: [{ phone: "79120000777", name: "Анна", status: "pending" }, { phone: "79120000778", name: "Олег", status: "pending" }] }));
}
/** Подготовка вложений WhatsApp Web: запоминает, что пришло. */
function fakeMedia() {
  const was = window.require;
  window.__media = [];
  const Opaque = { createFromData: async (file, type) => { if (!(file instanceof File)) throw new Error("чужой File"); return { name: file.name, type, size: file.size }; } };
  window.require = (n) => n === "WAWebMediaOpaqueData" ? Opaque : n === "WAWebPrepRawMedia" ? {
    prepRawMedia: (o, p) => ({
      waitForPrep: async () => ({}),
      sendToChat({ chat, options }) {
        if (window.__refuse === o.name) return Promise.resolve({ messageSendResult: "ERROR_UPLOAD" });
        window.__media.push([chat.id.user, o.name, o.type, o.size, !!p.asDocument, options.caption || ""]);
        return Promise.resolve({ messageSendResult: "OK" });
      },
    }),
  } : was(n);
}
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, "serve.cjs"), String(PORT)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 700));
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOT_DIR ? 2 : 1, locale: "ru-RU", colorScheme: process.env.DARK ? "dark" : "light" })).newPage();
    const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.addInitScript(seed);
    await p.goto(`http://localhost:${PORT}/`);
    let f = null;
    for (let i = 0; i < 40 && !f; i++) { for (const x of p.frames()) if (await x.evaluate(() => window.__hvAccount === "a1" && !!window.__hvBot && window.__hvBot.ready()).catch(() => false)) f = x; await p.waitForTimeout(200); }
    check("страница аккаунта загружена", !!f);
    await f.evaluate(fakeMedia);
    await p.evaluate(() => window.__hvShell.openSheet("bcast"));
    await p.locator('[data-bc-tab="setup"]').click();
    const [ch] = await Promise.all([p.waitForEvent("filechooser"), p.locator('[data-bc="file"]').click()]);
    await ch.setFiles([{ name: "фото.png", mimeType: "image/png", buffer: PNG }, { name: "ещё.png", mimeType: "image/png", buffer: PNG }, { name: "Прайс.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1") }]);
    await p.waitForFunction(() => document.querySelectorAll(".bc-file").length === 3);
    await p.waitForTimeout(400);
    await shot(p, "bcast-files");
    check("фото с миниатюрой, документ без", (await p.locator('.bc-th[style*="blob:"]').count()) === 2, await p.locator(".bc-th").count());
    await p.locator(".bc-file", { hasText: "Прайс" }).locator("text=Текст 2").click();
    const st = await p.evaluate(() => { const B = window.__hvBc.state(); return B.files.map((x) => [x.name, x.variants]); });
    check("документ только с текстом 2", JSON.stringify(st) === '[["фото.png",[]],["ещё.png",[]],["Прайс.pdf",[1]]]', st);
    const picked = await p.evaluate(() => [0, 1].map((v) => window.__hvBc.pickFiles(v).map((x) => x.name.split(".")[1]).join()));
    check("одно случайное фото и документы своего текста", picked.join("|") === "png|png,pdf", picked);
    await p.evaluate(async () => { const B = window.__hvBc.state(); B.phase = "running"; B.lastVar = 0; const r = Math.random; Math.random = () => 0; await window.__hvBc.tick(); Math.random = r; });
    const sent = await f.evaluate(() => window.__media);
    check("текст подписью к фото, потом документ", sent.length === 2 && sent[0][0] === "79120000777" && /^image/.test(sent[0][2]) && sent[0][3] === PNG.length && sent[0][5] === "Добрый день, Анна!" && sent[1][1] === "Прайс.pdf" && sent[1][4] === true && !sent[1][5], sent);
    check("отмечено отправленным", (await p.evaluate(() => window.__hvBc.state().list[0].status)) === "sent");
    // документ не ушёл после фото: человеку уже что-то пришло, второй раз ему не пишем
    await f.evaluate(() => { window.__refuse = "Прайс.pdf"; });
    await p.evaluate(async () => { const B = window.__hvBc.state(); B.next = {}; B.lastVar = 0; const r = Math.random; Math.random = () => 0; await window.__hvBc.tick(); Math.random = r; });
    const second = await p.evaluate(() => { const B = window.__hvBc.state(); return [B.list[1].status, !!B.done["79120000778"]]; });
    check("ушло не всё: проверить вручную", second.join() === "unknown,true", second);
    await p.evaluate(() => { window.__hvBc.state().phase = "paused"; window.__hvShell.renderSheet(); });
    await p.locator('[data-bc-tab="setup"]').click();
    await p.locator('[data-bc="unfile"]').first().click();
    check("файл убирается", (await p.locator(".bc-file").count()) === 2);
    await p.reload();
    await p.waitForTimeout(800);
    check("после перезапуска файлы на месте", (await p.evaluate(() => window.__hvBc.state().files.length)) === 2);
    check("нет ошибок на странице", !errs.length, errs);
  } finally { await b.close(); srv.kill(); }
  process.exit(failed ? 1 : 0);
})();
