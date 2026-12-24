// Галочки в своём списке чатов (src/labels.js): blue only for a message that is read, and they change when it is.
// Run: NODE_PATH=$(npm root -g) node tools/preview/ticks-test.mjs [folder for screenshots]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
let failed = 0;
const check = (name, ok, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` — got ${JSON.stringify(got)}`}`); if (!ok) failed++; };
const srv = await serve();
const browser = await chromium.launch();
const errs = [];
for (const colorScheme of ['light', 'dark']) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 820 }, locale: 'ru-RU', colorScheme, deviceScaleFactor: out ? 2 : 1 })).newPage();
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${srv.address().port}/?s=main`);
  await page.waitForTimeout(900);
  const f = page.frames().find((x) => x.url().includes('demo.html'));
  await f.evaluate(() => {
    const now = Math.floor(Date.now() / 1000);
    const mk = (i, name, fromMe, ack) => ({ id: { _serialized: `7900000000${i}@c.us`, user: `7900000000${i}` }, formattedTitle: name, unreadCount: 0, t: now - i * 60,
      msgs: { _models: [{ id: { fromMe }, type: 'chat', body: 'Добрый день! Как дела?', t: now - i * 60, ack }] } });
    const all = [mk(1, 'Ошибка', true, -1), mk(2, 'Ожидает', true, 0), mk(3, 'Отправлено', true, 1), mk(4, 'Доставлено', true, 2), mk(5, 'Прочитано', true, 3), mk(6, 'Прослушано', true, 4), mk(7, 'Неизвестно', true, undefined), mk(8, 'Входящее', false, 3)];
    window.__hvrStore = { Chat: { getActive: () => null, get: (k) => all.find((c) => c.id._serialized === k) || null, _models: all } };
    window.__hvSortSet({ enabled: true, rules: [{ id: 'unread', on: true }, { id: 'pinned', on: true }] });
  });
  await page.waitForTimeout(2300);
  const got = () => f.evaluate(() => Object.fromEntries([...document.querySelectorAll('#hv-sort [data-hvk]')].map((r) => {
    const s = r.querySelector('svg[data-ack]'); return [r.dataset.hvn, s ? [s.getAttribute('aria-label'), s.querySelector('path').getAttribute('fill') === '#53bdeb'] : null];
  })));
  const want = { Ошибка: ['Не отправлено', false], Ожидает: ['Ожидает отправки', false], Отправлено: ['Отправлено', false], Доставлено: ['Доставлено', false], Прочитано: ['Прочитано', true], Прослушано: ['Прочитано', true], Неизвестно: null, Входящее: null };
  const g = await got();
  check(`${colorScheme}: each message has the ticks of its own state`, JSON.stringify(g) === JSON.stringify(want), g);
  if (out) await page.screenshot({ path: `${out}/ticks-${colorScheme}.png`, clip: { x: 0, y: 0, width: 640, height: 820 } });
  await f.evaluate(() => { window.__hvrStore.Chat._models[3].msgs._models[0].ack = 3; });
  await page.waitForTimeout(2300);
  check(`${colorScheme}: delivered, then read: the ticks turn blue`, JSON.stringify((await got())['Доставлено']) === '["Прочитано",true]', await got());
}
check('no errors on the page', !errs.length, errs);

await browser.close(); srv.close();
process.exit(failed ? 1 : 0);
