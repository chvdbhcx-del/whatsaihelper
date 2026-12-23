// «Рассылка» → «По статусу» (ui/broadcast.js) with made-up people: the chips, the ticks, the queue.
// Run: NODE_PATH=$(npm root -g) node tools/preview/people-test.mjs
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
let failed = 0;
const check = (name, ok, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` — got ${JSON.stringify(got)}`}`); if (!ok) failed++; };
const srv = await serve();
const browser = await chromium.launch();
const open = async (s) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 1000 }, locale: 'ru-RU' })).newPage();
  page.on('pageerror', (e) => check('no page errors', false, String(e)));
  await page.goto(`http://127.0.0.1:${srv.address().port}/?s=${s}`); await page.waitForTimeout(700);
  return [page, page.frameLocator('#pane')];
};
{
  const [page, f] = await open('bcpage-bcdraft');
  const names = () => f.locator('.bc-person b').allTextContents();
  check('opens on «По статусу» when someone has one', await f.locator('#bcPeople').isVisible() && !(await f.locator('#bcNums').isVisible()));
  check('a chip for every own status, the empty ones too', (await f.locator('.bc-fchip').allTextContents()).join('|') === 'Все 9|Новый 0|Знакомство 5|В работе 1|Отказ 2|Готово 1|# VIP 2|# опт 2', await f.locator('.bc-fchip').allTextContents());
  await f.locator('[data-f="s:no"]').click();
  check('«Отказ» shows its people only', (await names()).join() === 'Виктор,Марина Л.', await names());
  await f.locator('.bc-person input').first().check();
  await f.locator('[data-f="s:meet"]').click();
  check('who was written to cannot be ticked', await f.locator('.bc-person.off input').isDisabled() && /уже писали/.test(await f.locator('.bc-person.off').innerText()));
  await f.locator('#bcPplAll').click();
  check('ticks add up across the chips', /\(5\)/.test(await f.locator('#bcPplAdd').innerText()), await f.locator('#bcPplAdd').innerText());
  await f.locator('#bcPplQ').fill('анна');
  check('search by name', (await names()).join() === 'Анна Соколова', await names());
  await f.locator('#bcPplAdd').click(); await page.waitForTimeout(200);
  const sent = await page.evaluate(() => window.__HV.bcImported);
  check('the queue gets the ticked ones, not the written ones', sent.split('\n').length === 5 && sent.includes('+79991234503;Виктор') && !sent.includes('+79991234507'), sent);
  await f.locator('[data-src=nums]').click();
  check('«По номерам» has the list field and «Новая рассылка»', await f.locator('#bcList').isVisible() && await f.locator('#bcNew').isVisible());
}
{
  const [, f] = await open('bcpage-bcempty-bcnostatus');
  check('no statuses yet: still opens on «По статусу» and says how to set one', await f.locator('#bcPplNone').isVisible() && !(await f.locator('#bcPplBox').isVisible()));
  check('and shows which statuses there are', (await f.locator('.bc-fchip').count()) > 4 && (await f.locator('.bc-fchip:visible').count()) > 4, await f.locator('.bc-fchip').allTextContents());
  await f.locator('[data-src=nums]').click();
  check('«По номерам» is one click away', await f.locator('#bcList').isVisible());
}
{
  const [, f] = await open('bcpage');
  check('nothing can be added while it is sending', await f.locator('.bc-person input').first().isDisabled() && await f.locator('#bcPplAdd').isDisabled());
}
// a chat keyed «@lid» gets its phone number from WhatsApp's table
{
  const [page] = await open('main');
  const d = page.frames().find((x) => x.url().includes('demo.html'));
  const tel = await d.evaluate(() => {
    const was = window.require;
    window.require = (n) => ({ WAWebWidFactory: { createWid: (s) => s }, WAWebApiContact: { getPhoneNumber: (w) => (w === '1112223334@lid' ? { user: '79001112233' } : null) } })[n];
    window.__hvMeta().chats['1112223334@lid'] = { name: 'Вера', status: 'new', labels: [], note: '' };
    window.__hvMeta().chats['5556667778@lid'] = { name: 'Нет', status: 'new', labels: [], note: '' };
    window.__hvStatusesSet(window.__hvMeta().statuses || [{ id: 'new', name: 'Новый', color: '#1e88e5' }], Date.now());
    window.require = was;
    const c = window.__hvMeta().chats; return [c['1112223334@lid'].tel, c['5556667778@lid'].tel];
  });
  check('@lid: the number is kept, an unknown one is left out', tel[0] === '79001112233' && tel[1] === undefined, tel);
}
await browser.close(); srv.close();
process.exit(failed ? 1 : 0);
