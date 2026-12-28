// The scripts that put text into WhatsApp's message field (src/repeat.js, broadcast.js, templates.js) against a field
// made of the real Lexical editor, the one WhatsApp Web uses: the text must go in once, be sent once and never stay behind.
// Once: mkdir /tmp/lex && cd /tmp/lex && npm init -y && npm i lexical @lexical/rich-text @lexical/plain-text esbuild
// Run: LEXICAL_DIR=/tmp/lex NODE_PATH=$(npm root -g) node tools/preview/lexical-test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src');
const dir = process.env.LEXICAL_DIR;
if (!dir) { console.error('LEXICAL_DIR is not set (see the first lines of this file)'); process.exit(2); }
const read = (f) => fs.readFileSync(path.join(process.env.SRC_DIR || src, f), 'utf8');
const { build } = createRequire(path.join(dir, 'package.json'))('esbuild');
const LEX = (await build({ stdin: { resolveDir: dir, contents: `
import { createEditor, $getRoot } from 'lexical';
import { registerRichText } from '@lexical/rich-text'; import { registerPlainText } from '@lexical/plain-text';
window.mount = (rich) => {
  const el = document.querySelector('footer [contenteditable]');
  const ed = createEditor({ namespace: 'wa', onError: (e) => { throw e; } });
  ed.setRootElement(el); (rich ? registerRichText : registerPlainText)(ed);
  window.value = () => ed.getEditorState().read(() => $getRoot().getTextContent());
  window.wipe = () => ed.update(() => $getRoot().clear());
};` }, bundle: true, format: 'iife', write: false, logLevel: 'warning' })).outputFiles[0].text;

const browser = await chromium.launch();
let failed = 0;
const check = (name, ok, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` — got ${JSON.stringify(got)}`}`); if (!ok) failed++; };
const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();

async function open(rich) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => check('no errors on the page', false, String(e)));
  await page.setContent(`<div id=app><div id=pane-side></div><div id=main><header><span dir=auto>Анна</span></header><div id=log></div>
    <footer><div contenteditable=true role=textbox style="min-height:20px"></div><button aria-label="Отправить">↑</button></footer></div></div>`);
  await page.addScriptTag({ content: LEX });
  await page.evaluate((r) => {
    mount(r);
    const mk = (id) => ({ id: { _serialized: id, server: 'c.us', user: id }, formattedTitle: id, t: 1, msgs: { _models: [{ id: { fromMe: true }, type: 'chat', body: 'x', t: 1 }] } });
    const all = [mk('a@c.us'), mk('b@c.us')]; window.active = all[0]; window.sent = [];
    window.__hvrStore = { Chat: { getActive: () => window.active, _models: all }, Cmd: { openChatBottom: ({ chat }) => { window.active = chat; wipe(); } } };
    document.querySelector('footer button').onclick = () => {
      const t = value(); if (!t) return;
      sent.push(t); active.msgs._models.push({ id: { fromMe: true }, type: 'chat', body: t, t: 2 });
      const d = document.createElement('div'); d.className = 'message-out'; d.textContent = t; document.querySelector('#log').append(d); wipe();
    };
  }, rich);
  return page;
}
async function drive(page, file, tag, job, during) {
  const script = read(file).replace('__JOB__', JSON.stringify({ nonce: 'n1', ...job }));
  for (let i = 0; i < 60; i++) {
    await page.evaluate(script);
    const t = await page.title();
    if (t.startsWith('⁣' + tag)) return { ...JSON.parse(t.slice(t.indexOf('n1:') + 3)), sent: await page.evaluate(() => sent), left: await page.evaluate(() => value()) };
    if (during) await during(page, i);
    await page.waitForTimeout(300);
  }
  return { r: 'no answer', left: await page.evaluate(() => value()) };
}
const type = (page, t) => page.locator('footer [contenteditable]').pressSequentially(t);
const paste = async (page, t) => {
  await page.evaluate((x) => {
    const f = document.querySelector('footer [contenteditable]'); f.focus();
    const dt = new DataTransfer(); dt.setData('text/plain', x);
    f.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, t);
  await page.waitForTimeout(100);
};
const once = (g, t) => g.r === 'ok' && g.sent.length === 1 && norm(g.sent[0]) === norm(t) && !g.left;

for (const rich of [false, true]) {
  const n = rich ? 'rich' : 'plain';
  for (const text of ['Здравствуйте я менеджер 👋', 'Первая строка\n\nВторая ❤️ строка']) {
    const w = `${n}, ${text.includes('\n') ? 'lines' : 'one line'}`;
    let p = await open(rich);
    let g = await drive(p, 'repeat.js', 'HVR:', { mode: 'send', key: 'a@c.us', out: 1, text });
    check(`repeat (${w}): sent once, the field is empty`, once(g, text), g); await p.close();

    p = await open(rich);
    g = await drive(p, 'broadcast.js', 'HVB:', { here: true, text });
    check(`auto-reply (${w}): sent once, the field is empty`, once(g, text) && g.appeared, g); await p.close();

    p = await open(rich);
    await p.evaluate(read('templates.js').replace('__TPL__', JSON.stringify([{ title: 'Привет', text }])));
    await type(p, '/при'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    let v = await p.evaluate(() => value());
    check(`template (${w}): replaces the «/», once`, norm(v) === norm(text), v);
    await p.evaluate((t) => window.__hvPut(document.querySelector('footer [contenteditable]'), t), 'Другой текст'); await p.waitForTimeout(150);
    v = await p.evaluate(() => value());
    check(`AI draft (${w}): replaces the text, once`, v === 'Другой текст', v); await p.close();
  }
  const text = 'Здравствуйте я менеджер 👋';
  let p = await open(rich); await type(p, text + text);
  let g = await drive(p, 'repeat.js', 'HVR:', { mode: 'send', key: 'a@c.us', out: 1, text });
  check(`${n}: the doubled text an older version left is replaced and sent once`, once(g, text), g); await p.close();

  p = await open(rich); await type(p, text + text);
  g = await drive(p, 'repeat.js', 'HVR:', { mode: 'send', key: 'b@c.us', out: 1, text: 'Напоминаю о себе' });
  check(`${n}: a doubled left-over in the open chat does not hold up another chat`, once(g, 'Напоминаю о себе'), g); await p.close();

  // the client's screenshot of 28.12: the text stands in the field twice, one under the other
  const ask = 'Здравствуйте! Подскажите, актуально обращение?';
  for (const left of [ask + ask, ask + '\n' + ask]) {
    for (const [file, tag, job] of [['repeat.js', 'HVR:', { mode: 'send', key: 'a@c.us', out: 1 }], ['broadcast.js', 'HVB:', { here: true }]]) {
      for (const t of [ask, 'Напоминаю о себе']) {
        if (file === 'repeat.js' && t !== ask) continue; // another chat's left-over is checked above
        p = await open(rich); await paste(p, left);
        g = await drive(p, file, tag, { ...job, text: t });
        check(`${n}, ${file}: a doubled left-over (${left.includes('\n') ? 'two lines' : 'one line'}) gives way to «${t.slice(0, 12)}…»`, once(g, t), g); await p.close();
      }
    }
  }
  for (const own of ['мой черновик', ask, 'ахахахахахахахахахахахахахахах', 'да да да да']) {
    p = await open(rich); await paste(p, own);
    g = await drive(p, 'broadcast.js', 'HVB:', { here: true, text });
    check(`${n}, broadcast.js: a person's draft «${own.slice(0, 12)}» is left alone`, g.r === 'draft_present' && !g.sent.length && g.left === own, g); await p.close();
  }

  for (const key of ['a@c.us', 'b@c.us']) {
    p = await open(rich); await type(p, 'мой черновик');
    g = await drive(p, 'repeat.js', 'HVR:', { mode: 'send', key, out: 1, text });
    check(`${n}: a person's draft is left alone (${key})`, g.r === 'draft_present' && !g.sent.length && g.left === 'мой черновик', g); await p.close();
  }

  p = await open(rich);
  g = await drive(p, 'repeat.js', 'HVR:', { mode: 'send', key: 'a@c.us', out: 1, text }, async (pg, i) => { if (i === 0) await type(pg, ' и ещё'); });
  check(`${n}: a person types into it meanwhile: not sent, nothing erased`, g.r === 'draft_present' && !g.sent.length && /и ещё/.test(g.left), g); await p.close();

  p = await open(rich); await p.evaluate(() => { document.querySelector('footer button').remove(); });
  g = await drive(p, 'repeat.js', 'HVR:', { mode: 'send', key: 'a@c.us', out: 1, text });
  check(`${n}: no send button: nothing stays in the field`, g.r === 'no_send_button' && !g.left, g); await p.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
