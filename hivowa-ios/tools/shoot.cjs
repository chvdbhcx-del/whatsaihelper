// Рендеры и проверка на макете: node tools/shoot.cjs  (снимки в tools/out/)
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const OUT = path.join(__dirname, "out");
const PORT = 8790;
const H = 3600000;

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
  try {
    for (const dark of [false, true]) {
      const sfx = dark ? "dark" : "light";
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
      const p = await ctx.newPage();
      p.on("pageerror", (e) => console.log("ERR", e.message));
      await p.addInitScript((H) => {
        if (location.pathname !== "/" || window.top !== window || localStorage.getItem("hv.shell")) return;
        const now = Date.now();
        localStorage.setItem("hv.shell", JSON.stringify({
          accounts: [
            { id: "a1", name: "Работа", color: "#e0533d", repeatOn: true, repeatOnAt: 1 },
            { id: "a2", name: "Магазин", color: "#2f9e6e", repeatOn: true, repeatOnAt: 1 },
            { id: "a3", name: "Личный", color: "#3a8ee6", repeatOn: false, repeatOnAt: 0 },
            { id: "a4", name: "Поддержка", color: "#7a5af8", repeatOn: false, repeatOnAt: 0 },
          ],
          active: "a1",
          repeat: { enabled: true, enabledAt: 1, delayHours: 24, mode: "same", customText: "Здравствуйте! Напомню о своём сообщении выше 🙂", nightHold: false, nightFrom: 21, nightTo: 9, dailyLimit: 30 },
          waiting: { a2: [{ chatId: "79120000011@c.us", name: "Пётр Волков", preview: "📄 Прайс-декабрь.pdf", sentAt: now - 15.2 * H, due: now + 8.8 * H }] },
          unread: { a2: 3, a4: 12 },
          journal: [],
        }));
      }, H);
      await p.goto(`http://localhost:${PORT}/`);
      await p.waitForTimeout(1500);
      const fr = p.frame({ name: "hv:a1" });
      await fr.evaluate(() => window.__hvRepeat.scan({ dry: true }));
      await p.waitForTimeout(300);
      await p.screenshot({ path: `${OUT}/1-accounts-${sfx}.png` });
      await fr.click("text=Марина Л.", { force: true });
      await p.waitForTimeout(300);
      await p.screenshot({ path: `${OUT}/2-chat-${sfx}.png` });
      await fr.click(".hv-back");
      await feature(p, "repeat");
      await p.waitForTimeout(300);
      await p.screenshot({ path: `${OUT}/3-repeat-settings-${sfx}.png` });
      await p.click("[data-tab=waiting]");
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${OUT}/4-waiting-${sfx}.png` });
      // просроченный повтор: двигаем сообщение Ирины на 2 ч назад и запускаем проверку
      await fr.evaluate(() => { const c = window.require("WAWebCollections").Chat.getModelsArray()[0]; c._arr[0].t -= 2 * 3600; return window.__hvRepeat.scan(); });
      await p.waitForTimeout(300);
      checks.push(["forward sent", JSON.stringify(await fr.evaluate(() => window.__forwards))]);
      await p.click("[data-tab=journal]");
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${OUT}/5-journal-${sfx}.png` });
      await p.click("[data-act=close]");
      // хранилища раздельные
      checks.push(["shell keys", JSON.stringify(await p.evaluate(() => Object.keys(localStorage).sort()))]);
      checks.push(["frame sees own key", await fr.evaluate(() => Object.keys(localStorage).join(","))]);
      await p.click("[data-id=a2]");
      await p.waitForTimeout(1200);
      await p.screenshot({ path: `${OUT}/6-switch-${sfx}.png` });
      checks.push(["frames", String(await p.evaluate(() => [...document.querySelectorAll("iframe")].map((f) => f.name).join(",")))]);
      await p.click("[data-act=add]");
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${OUT}/7-add-${sfx}.png` });
      await p.click("[data-act=close]");
      await p.click("[data-id=a2]"); // повторное нажатие на открытый — меню
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${OUT}/8-menu-${sfx}.png` });
      await p.click("#menu", { position: { x: 20, y: 20 } });
      await p.click("[data-act=settings]");
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${OUT}/9-settings-${sfx}.png` });
      if (!dark) {
        const p2 = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
        await p2.goto(`http://localhost:${PORT}/`);
        await p2.waitForTimeout(300);
        await p2.screenshot({ path: `${OUT}/0-first-run-light.png` });
      }
      await ctx.close();
    }
  } finally {
    await b.close();
    srv.kill();
  }
  for (const [k, v] of checks) console.log(k + ":", v);
})();
