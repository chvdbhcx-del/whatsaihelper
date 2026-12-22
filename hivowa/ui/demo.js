const SETS = [
  { chats: [['Отдел продаж','Счёт отправил, ждём оплату',3,'#e5574d'],['Марина Л.','Созвон в 15:00?',1,'#7b61ff'],['Склад','Поставка пришла',0,'#22b07d'],['Логистика','Машина будет к 11',0,'#2a9df4'],['Бухгалтерия','Акты подписаны',0,'#d1499b'],['Игорь','👍',0,'#00a7b5']],
    talk: [['Добрый день! Счёт за ноябрь готов?',0,'10:02'],['Да, отправил на почту, продублирую сюда',1,'10:05'],['Отлично, спасибо',0,'10:06'],['Счёт отправил, ждём оплату',1,'10:07']] },
  { chats: [['Мама','Купи хлеба по дороге',2,'#f7891f'],['Семья','Фото с выходных 📷',5,'#22b07d'],['Аня','Завтра в кино?',0,'#7b61ff'],['Дом 12, подъезд 3','Отключат воду в среду',0,'#8a6a4f'],['Тренер','Тренировка в 19:00',0,'#2a9df4']],
    talk: [['Ты сегодня поздно?',0,'17:40'],['Часов в 8 буду',1,'17:42'],['Купи хлеба по дороге',0,'17:43']] },
  // a chat: [name, last message, unread, colour, its own messages?, header subtitle?]
  { chats: [['Клиенты VIP','Новый заказ #1042',4,'#e5574d',null,'12 участников'],['Ирина Соколова','Здравствуйте! Сколько стоит доставка по городу?',1,'#00a7b5',[['Добрый день! Есть ли у вас саженцы яблони?',0,'вчера'],['Да, предзаказ открыт, саженцы придут в апреле.',1,'вчера'],['Здравствуйте! Сколько стоит доставка по городу?',0,'14:31']],'в сети'],['Поддержка','Тикет закрыт',0,'#00a7b5'],['Олег Р.','Скинь прайс',1,'#7b61ff'],['Рассылка','Отправлено 120 из 120',0,'#22b07d']],
    talk: [['Здравствуйте, можно оформить заказ?',0,'12:10'],['Конечно, что нужно?',1,'12:11'],['Новый заказ #1042',0,'12:15']] },
];
const id = location.hash.slice(1) || '0';
// preview scenario «main-rp»: the first account shows a new client who has not answered yet
const RP = (() => { try { return /rp/.test(window.top.__HV.scen) && id === 'a1'; } catch { return false; } })();
if (RP) SETS.unshift({ chats: [
  ['Ирина Соколова', 'Здравствуйте, Ирина! Это «Сад и дом». Вы оставляли заявку…', 0, '#00a7b5', [['Здравствуйте, Ирина! Это «Сад и дом». Вы оставляли заявку на саженцы яблони — подскажите, на какой адрес доставить?', 1, '19:42']], 'был(а) вчера в 21:15'],
  ['Олег Р.', '✓✓ Здравствуйте, Олег! Это «Сад и дом». Готовы оформить…', 0, '#7b61ff'],
  ['Клиенты VIP', 'Новый заказ #1042', 4, '#e5574d', null, '12 участников'],
  ['Марина Л.', 'Спасибо, заберу завтра', 1, '#d1499b'],
  ['Склад', 'Поставка пришла', 0, '#22b07d']],
  talk: [['Здравствуйте', 0, '10:00']] });
let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
const set = RP ? SETS[0] : SETS[h % SETS.length];
const ini = (n) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
// WhatsApp's look for a chat without a photo: a grey circle with a person (a group: two people)
const PERSON = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 212 212'%3E%3Cpath fill='%23fff' d='M106 45c22 0 38 17 38 38s-16 38-38 38-38-17-38-38 16-38 38-38zm0 90c38 0 66 17 76 43a106 106 0 0 1-152 0c10-26 38-43 76-43z'/%3E%3C/svg%3E\")";
const GROUP = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 212 212'%3E%3Cg fill='%23fff'%3E%3Ccircle cx='80' cy='82' r='28'/%3E%3Ccircle cx='140' cy='90' r='22'/%3E%3Cpath d='M28 160c6-26 26-40 52-40s46 14 52 40a106 106 0 0 1-104 0zM128 124c24-2 44 10 52 34a106 106 0 0 1-30 18c-2-22-10-38-22-52z'/%3E%3C/g%3E%3C/svg%3E\")";
const avatar = (el, sub) => { el.textContent = ''; el.style.backgroundImage = /участник/.test(sub || '') ? GROUP : PERSON; };
document.querySelectorAll('.av-ph').forEach((e) => avatar(e));
const list = document.getElementById('list');
const TIMES = RP ? ['вчера', '15:20', '15:02', '14:47', '13:10'] : ['10:07','09:51','вчера','вчера','пн','вс'];
set.chats.forEach(([n, m, c, col, , sub], i) => {
  const el = document.createElement('div');
  el.className = 'chat' + (i === 0 ? ' on' : '');
  el.innerHTML = `<div class="av"></div><div class="mid"><div class="row"><span class="nm"></span><span class="tm${c ? ' un' : ''}">${TIMES[i] || 'вс'}</span></div><div class="row"><span class="msg"></span>${c ? `<span class="cnt">${c}</span>` : ''}</div></div>`;
  avatar(el.querySelector('.av'), sub);
  el.dataset.sub = sub || '';
  el.querySelector('.nm').textContent = n;
  const mine = m.startsWith('✓✓ ');
  el.querySelector('.msg').textContent = mine ? m.slice(3) : m;
  if (mine) el.querySelector('.msg').insertAdjacentHTML('afterbegin', '<span class="tk">✓✓</span>');
  list.append(el);
});
const navUnread = set.chats.filter((c) => c[2]).length;
document.getElementById('navUnread').textContent = navUnread || '';
document.getElementById('navUnread').hidden = !navUnread;
const [n0, , , c0, , sub0] = set.chats[0];
document.getElementById('head').innerHTML = `<div class="av"></div><div><b></b><small>${sub0 || 'в сети'}</small></div><div class="ib"><svg class="i" viewBox="0 0 24 24"><rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3"/></svg></div><div class="ib"><svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg></div><div class="ib"><svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="5.5" r=".9" fill="currentColor"/><circle cx="12" cy="12" r=".9" fill="currentColor"/><circle cx="12" cy="18.5" r=".9" fill="currentColor"/></svg></div>`;
document.querySelector('#head b').textContent = n0;
avatar(document.querySelector('#head .av'), sub0);
const msgs = document.getElementById('msgs');
// Messages use web.whatsapp.com's class names (messageWrapper, sticker, actionsMenu, modal…), so the
// motion layer (motion.js) animates this page exactly as it animates WhatsApp.
function message(t, me, tm, sticker = false) {
  const w = document.createElement('div'); w.className = 'messageWrapper ' + (me ? 'message-out messageWrapper--out' : 'message-in');
  const prev = msgs.lastElementChild;
  if (!prev || !prev.classList.contains('messageWrapper') || prev.classList.contains('messageWrapper--out') !== !!me) w.classList.add('first');
  const b = document.createElement('div'); b.className = 'b' + (me ? ' me' : '');
  if (sticker) { b.className = 'sticker'; b.textContent = t; } else { b.textContent = t; const i = document.createElement('i'); i.textContent = tm; b.append(i); }
  w.append(b); msgs.append(w);
  return w;
}
const pill = (t, cls = '') => { const d = document.createElement('div'); d.className = 'sys ' + cls; d.textContent = t; msgs.append(d); };
const showChat = (i = 0) => {
  msgs.textContent = '';
  pill('Сообщения и звонки защищены сквозным шифрованием. Никто, даже WhatsApp, не может их прочитать или прослушать.', 'e2e');
  let day = '';
  for (const [t, me, tm] of set.chats[i][4] || set.talk) {
    const d = /вчера/.test(tm) ? 'Вчера' : 'Сегодня';
    if (d !== day) { pill(d); day = d; }
    message(t, me, /вчера/.test(tm) ? '18:20' : tm);
  }
};
showChat();
const clock = () => new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const input = document.getElementById('input');
// the message field is a contenteditable textbox, like WhatsApp's (Lexical)
function send() { const t = input.innerText.trim(); if (!t) return; input.textContent = ''; message(t, 1, clock()); }
document.getElementById('send').addEventListener('click', send);
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
input.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
let menu = null;
const closeMenu = () => { menu?.remove(); menu = null; };
document.getElementById('emoji').addEventListener('click', (e) => {
  e.stopPropagation();
  if (menu) return closeMenu();
  menu = document.createElement('div'); menu.className = 'emojisMenu';
  for (const em of ['👍', '❤️', '😂', '🔥', '🎉', '😮', '🙏', '👏', '😎', '🤝', '✅', '🚀']) {
    const b = document.createElement('button'); b.textContent = em;
    b.addEventListener('click', () => { closeMenu(); message(em, 1, clock(), true); });
    menu.append(b);
  }
  document.body.append(menu);
});
msgs.addEventListener('contextmenu', (e) => {
  const w = e.target.closest('.messageWrapper'); if (!w) return;
  e.preventDefault(); closeMenu();
  menu = document.createElement('div'); menu.className = 'actionsMenu';
  const items = [['Ответить', () => {}], ['Переслать', () => {}], ['Выделить', () => w.classList.toggle('messageWrapper--selection')], ['Удалить', () => confirmDelete(w), true]];
  for (const [label, act, danger] of items) {
    const b = document.createElement('button'); b.className = 'actionsMenuItem' + (danger ? ' actionsMenuItem--danger' : ''); b.textContent = label;
    b.addEventListener('click', () => { closeMenu(); act(); });
    menu.append(b);
  }
  document.body.append(menu);
  menu.style.left = Math.min(e.clientX, innerWidth - menu.offsetWidth - 8) + 'px';
  menu.style.top = Math.min(e.clientY, innerHeight - menu.offsetHeight - 8) + 'px';
});
function confirmDelete(w) {
  const bd = document.createElement('div'); bd.className = 'backdrop';
  bd.innerHTML = '<div class="modal" role="dialog" aria-label="Удалить сообщение"><b>Удалить сообщение?</b><p>Сообщение удалится у всех участников чата.</p><div class="modalActions"><button>Отмена</button><button class="actionsMenuItem--danger">Удалить</button></div></div>';
  const [no, yes] = bd.querySelectorAll('button');
  no.addEventListener('click', () => bd.remove());
  yes.addEventListener('click', () => { bd.remove(); w.remove(); });
  document.body.append(bd);
}
document.addEventListener('click', (e) => { if (menu && !menu.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); document.querySelector('.backdrop')?.remove(); } });
// another chat: the chat pane slides in, as in WhatsApp
list.addEventListener('click', (e) => {
  const c = e.target.closest('.chat'); if (!c || c.classList.contains('on')) return;
  list.querySelector('.chat.on')?.classList.remove('on'); c.classList.add('on');
  const i = [...list.children].indexOf(c);
  const [n, , , col, , sub] = set.chats[i];
  c.querySelector('.cnt')?.remove();
  document.querySelector('#head small').textContent = sub || 'в сети';
  document.querySelector('#head b').textContent = n; avatar(document.querySelector('#head .av'), sub);
  history.pushState(null, '', '?chat=' + i + location.hash);
  showChat(i);
});
document.querySelector('main').classList.add('openedChat');
const unread = set.chats.reduce((s, c) => s + c[2], 0);
document.title = unread ? `(${unread}) Демо` : 'Демо';

// the auto-repeat strip (in the app: src/repeat.js inside web.whatsapp.com)
if (RP) {
  const bar = document.createElement('div'); bar.className = 'hv-rp';
  bar.innerHTML = '<svg viewBox="0 0 24 24"><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></svg><span><b>Автоповтор через 36 мин</b>, если клиент не ответит: ваше сообщение уйдёт ещё раз сегодня в 19:42</span><button>Повторить сейчас</button><button class="q">Не повторять</button>';
  document.querySelector('footer').before(bar);
}
