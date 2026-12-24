// labels.js the way the app runs it: before the page has its <html> (initialization_script), on a list that is virtual
// as WhatsApp's is (few row nodes, given to other chats while it scrolls), with WhatsApp's data of today.
// Run: NODE_PATH=$(npm root -g) node tools/preview/start-test.mjs [folder for screenshots]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
let failed = 0;
const check = (name, ok, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` — got ${JSON.stringify(got)}`}`); if (!ok) failed++; };

const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{margin:0;font:15px sans-serif;display:flex;height:100vh}#side{width:420px;display:flex;flex-direction:column;position:relative}
#top{height:120px;flex:none}#pane-side{flex:1;overflow-y:auto;position:relative}#grid{position:relative}
.r{position:absolute;left:0;top:0;width:100%;height:72px;display:flex;align-items:center;gap:12px;padding:0 14px;box-sizing:border-box}
.r img{width:48px;height:48px;border-radius:50%}.r p{margin:0;color:#667}.r .t{margin-left:auto}
</style></head><body><div id="side"><div id="top"></div><div id="pane-side"><div id="grid"></div></div></div><script>
const PIC = (i) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="hsl(' + i * 37 + ',60%,50%)"/></svg>');
const N = 40, pics = new Map(); window.asked = [];
const chats = Array.from({ length: N }, (_, i) => ({ i, id: { _serialized: '7900000' + (1000 + i) + '@c.us', user: '7900000' + (1000 + i) }, formattedTitle: 'Клиент ' + i, msgs: [], unreadCount: 0, t: 1790000000 - i * 60, contact: {} }));
const byId = (id) => chats.find((c) => c.id._serialized === String(id._serialized || id));
// the picture's address is no longer a field of the model: WhatsApp counts it in a module of its own
const Pics = { get: (id) => pics.get(String(id._serialized || id)), find: async (id) => { const c = byId(id); window.asked.push(c.i); await new Promise((r) => setTimeout(r, 20)); if (c.i === 7) throw new Error('hidden'); const m = { n: c.i }; pics.set(c.id._serialized, m); return m; } };
const mods = { WAWebCollections: { Chat: { getModelsArray: () => chats, get: byId, getActive: () => null }, ProfilePicThumb: Pics }, WAWebProfilePicThumbGetters: { getImg: (m) => PIC(m.n) } };
window.require = (n) => { if (!mods[n]) throw new Error('no ' + n); return mods[n]; };
const pane = document.getElementById('pane-side'), grid = document.getElementById('grid'); grid.style.height = N * 72 + 'px';
const nodes = Array.from({ length: 12 }, () => { const r = document.createElement('div'); r.className = 'r'; r.setAttribute('role', 'listitem'); r.innerHTML = '<img><div><span title=""></span><p>и все получится</p></div><span class="t">10:15</span>'; return r; });
const render = () => { const from = Math.max(0, Math.min(N - 12, Math.floor(pane.scrollTop / 72))); for (let i = from; i < from + 12; i++) { const r = nodes[i % 12]; if (r.dataset.i === String(i)) continue; r.dataset.i = i; r.style.transform = 'translateY(' + i * 72 + 'px)'; r.querySelector('img').src = PIC(i); const s = r.querySelector('span'); s.title = s.textContent = 'Клиент ' + i; } };
setTimeout(() => { grid.append(...nodes); render(); pane.addEventListener('scroll', () => setTimeout(render, 30)); }, 600);
</script></body></html>`;
const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE); });
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));

const META = { labels: [], chats: Object.fromEntries([[0, 'work'], [1, 'done'], [2, 'wait'], [4, 'urgent'], [5, 'done'], [25, 'work'], [38, 'urgent']].map(([i, status]) => [`7900000${1000 + i}@c.us`, { name: 'Клиент ' + i, status, labels: [], note: i === 1 ? 'ыфвфы' : '' }])) };
const browser = await chromium.launch();
const open = async (sort) => {
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 }, locale: 'ru-RU', deviceScaleFactor: out ? 2 : 1 })).newPage();
  page.errs = []; page.on('pageerror', (e) => page.errs.push(String(e)));
  const src = fs.readFileSync(new URL('../../src/labels.js', import.meta.url), 'utf8').replace('__META__', () => JSON.stringify(META)).replace('__SORT__', JSON.stringify({ enabled: sort, rules: [{ id: 'status', on: true }] }));
  await page.addInitScript(src);
  await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  await page.waitForTimeout(1500);
  return page;
};
// marks that stand on no row, or on the row of another chat; marks that are missing
const wrong = (page) => page.evaluate(() => {
  const NAME = { work: 'В работе', done: 'Готово', wait: 'Ждёт клиента', urgent: 'Срочно' };
  const pane = document.querySelector('#pane-side').getBoundingClientRect(); const bad = [];
  const marks = [...document.querySelectorAll('#hv-lb-list > div')].map((m) => ({ text: m.firstElementChild.textContent, y: (() => { const r = m.firstElementChild.getBoundingClientRect(); return r.top + r.height / 2; })() }));
  const rows = [...document.querySelectorAll('.r')].map((r) => { const s = r.querySelector('span').getBoundingClientRect(); const c = Object.values(window.__hvMeta().chats).find((x) => x.name === r.querySelector('span').title); return { name: r.querySelector('span').title, y: s.top + s.height / 2, want: c ? NAME[c.status] : '' }; });
  for (const r of rows) if (r.y > pane.top + 20 && r.y < pane.bottom - 20) { const m = marks.find((x) => Math.abs(x.y - r.y) < 3); if ((m ? m.text : '') !== r.want) bad.push([r.name, r.want, m && m.text]); }
  for (const m of marks) if (!rows.some((r) => Math.abs(r.y - m.y) < 3)) bad.push(['no row', m.text]);
  return bad;
});

const page = await open(false);
check('after a start the marks and the tabs come by themselves', await page.evaluate(() => !!document.querySelector('#hv-tabs') && document.querySelectorAll('#hv-lb-list > div').length === 5), await page.evaluate(() => document.querySelectorAll('#hv-lb-list > div').length));
check('they stand on their rows', !(await wrong(page)).length, await wrong(page));
await page.mouse.move(200, 400);
for (const [dy, what] of [[40, 'a little'], [1500, 'far'], [5000, 'to the end'], [-9000, 'back up']]) {
  await page.mouse.wheel(0, dy); await page.waitForTimeout(400);
  check(`the list scrolled ${what}: the marks went with their rows`, !(await wrong(page)).length, await wrong(page));
  if (out) await page.screenshot({ path: `${out}/scroll${dy}.png` });
}
// the rows and the marks at every frame of a slow scroll
await page.evaluate(() => { window.off = 0; window.frames_ = 0; const pane = document.querySelector('#pane-side'); let n = 0; const step = () => { pane.scrollTop += 9; if (++n < 60) requestAnimationFrame(step); }; const after = () => { const ch = new MessageChannel(); ch.port1.onmessage = () => { window.frames_++; const names = [...document.querySelectorAll('.r span[title]')].map((s) => { const r = s.getBoundingClientRect(); return r.top + r.height / 2; }); const m = [...document.querySelectorAll('#hv-lb-list > div')].map((x) => { const r = x.firstElementChild.getBoundingClientRect(); return r.top + r.height / 2; }); if (m.some((y) => !names.some((t) => Math.abs(t - y) < 3))) window.off++; }; ch.port2.postMessage(0); if (n < 60) requestAnimationFrame(after); }; requestAnimationFrame(step); requestAnimationFrame(after); });
await page.waitForTimeout(2000);
// a row given to another chat after the frame was drawn takes its mark along until the next one
check('a slow scroll: the marks move with the rows at every frame', await page.evaluate(() => window.frames_ > 20 && window.off <= 3), await page.evaluate(() => [window.off, window.frames_]));
// the page scrolls its list before any script runs: the marks must go with it by themselves, not at the next drawing
await page.evaluate(() => { document.querySelector('#pane-side').scrollTop = 60; }); await page.waitForTimeout(400);
check('they are fixed to their rows: no script is needed to move them', await page.evaluate(() => {
  const pane = document.querySelector('#pane-side'); const y = () => [...document.querySelectorAll('#hv-lb-list > div > div')].map((x) => x.getBoundingClientRect().top);
  const was = y(); const from = pane.scrollTop; pane.scrollTop = from > 40 ? from - 37 : from + 37; const by = from - pane.scrollTop;
  return was.length > 0 && by !== 0 && y().every((v, i) => Math.abs(v - was[i] - by) < 0.01);
}));
check('they do not make the list longer', await page.evaluate(() => { const p = document.querySelector('#pane-side'); return p.scrollHeight === document.querySelector('#grid').offsetHeight && p.scrollWidth === p.clientWidth; }));
await page.reload(); await page.waitForTimeout(1500);
check('after a reload too', !(await wrong(page)).length && await page.evaluate(() => !!document.querySelector('#hv-lb-list > div')), await wrong(page));

const own = await open(true);
const noPic = () => own.evaluate(() => { const sl = document.querySelector('.hv-sl'); const v = sl.getBoundingClientRect(); return [...sl.querySelectorAll('[data-nopic]')].filter((r) => { const b = r.getBoundingClientRect(); return b.bottom > v.top && b.top < v.bottom; }).map((r) => r.dataset.hvn); });
await own.waitForTimeout(3500);
check('our own list shows the pictures of the chats on screen', !(await noPic()).filter((n) => n !== 'Клиент 7').length, await noPic());
check('only chats on screen without a picture were asked for', await own.evaluate(() => window.asked.length > 0 && window.asked.length <= 9), await own.evaluate(() => window.asked));
if (out) await own.screenshot({ path: `${out}/own.png` });
await own.evaluate(() => { document.querySelector('.hv-sl').scrollTop = 1500; }); await own.waitForTimeout(4500);
check('and of those scrolled to', !(await noPic()).filter((n) => n !== 'Клиент 7').length, await noPic());
check('each chat is asked for once', await own.evaluate(() => new Set(window.asked).size === window.asked.length), await own.evaluate(() => window.asked));
check('no errors on the page', !page.errs.concat(own.errs).length, page.errs.concat(own.errs));

await browser.close(); srv.close();
process.exit(failed ? 1 : 0);
