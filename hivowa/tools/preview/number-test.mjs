// Свой номер и имя: src/own.js reads them from WhatsApp's page and tells Hivo WA. node hivowa/tools/preview/number-test.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import assert from 'node:assert';
const { chromium } = createRequire(import.meta.url)('playwright');
const src = readFileSync(new URL('../../src/own.js', import.meta.url), 'utf8');
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>WhatsApp</title>'); }).listen(0);
const b = await chromium.launch();
const run = async ({ store = {}, mods = null }) => {
  const c = await b.newContext();
  const p = await c.newPage();
  await p.goto(`http://localhost:${srv.address().port}/`);
  await p.evaluate(({ store, mods }) => {
    for (const k in store) localStorage.setItem(k, store[k]);
    if (mods) window.require = (n) => {
      if (n === 'WAWebUserPrefsMeUser' && mods.me) return { getMaybeMePnUser: () => mods.me };
      if (n === 'WAWebConnModel' && mods.name) return { Conn: { pushname: mods.name } };
      throw new Error('no module');
    };
    window.__t = [];
    const d = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
    Object.defineProperty(document, 'title', { configurable: true, get() { return d.get.call(document); }, set(v) { window.__t.push(v); d.set.call(document, v); } });
  }, { store, mods });
  await p.evaluate(src);
  await p.waitForTimeout(4600);
  const r = await p.evaluate(() => ({ own: window.__hvOwnNumber, name: window.__hvOwnName, told: window.__t, title: document.title }));
  await c.close();
  return r;
};
const [out, saved, asked, lid] = await Promise.all([
  run({ mods: { name: 'Чужая' } }),
  run({ store: { 'last-wid-md': '"79990001001:12@c.us"' }, mods: { name: ' Нина\n К. ' } }),
  run({ mods: { me: { _serialized: '79990001002@c.us' } } }),
  run({ store: { 'last-wid-md': '"123456789012345:3@lid"' } }),
]);
assert.deepStrictEqual([out.own, out.name, out.told], [undefined, undefined, []]);
console.log('ok   без входа ничего не сообщает');
assert.strictEqual(saved.own, '79990001001');
assert.strictEqual(saved.told[0], '\u2063HVN:79990001001');
assert.ok(saved.told.includes('\u2063HVU:Нина К.'));
assert.strictEqual(saved.title, 'WhatsApp');
console.log('ok   номер и имя вошедшего, заголовок возвращён');
assert.deepStrictEqual([asked.own, asked.name], ['79990001002', undefined]);
console.log('ok   номер берёт и из самого WhatsApp');
assert.strictEqual(lid.own, undefined);
console.log('ok   @lid за номер не принимает');
await b.close(); srv.close();
