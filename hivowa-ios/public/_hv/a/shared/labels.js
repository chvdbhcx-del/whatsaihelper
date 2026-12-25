// Скопировано из hivowa/src/labels.js (HEAD, 45b22dd) скриптом hivowa-ios/tools/sync-shared.sh. Не править здесь.
// Метки, статусы и заметки in a WhatsApp page (ported from Hivogram's chat folders/notes).
// A strip under the open chat's header: the dialog's status (Срочно / Открыт / В работе / Ждёт клиента /
// Готово, or the user's own), its labels and a private note. The chat list shows the status and labels next to each
// chat. Everything stays in this account's own page storage: WhatsApp and the client never see it.
// Injected into every account page at start (main.rs). The WhatsApp page is React's, so nothing
// here edits its nodes: the strip and the chips are our own elements, redrawn when the page changes.
(() => {
  if (window.__hvLbOn) return;
  window.__hvLbOn = true;
  const KEY = 'hv-meta-v1';
  // the statuses a new install has; the user can rename, recolour, reorder, add and delete them (statusEdit)
  const FIRST_STATUSES = [
    { id: 'urgent', name: 'Срочно', color: '#e53935' },
    { id: 'new', name: 'Открыт', color: '#1e88e5' },
    { id: 'work', name: 'В работе', color: '#f57c00' },
    { id: 'wait', name: 'Ждёт клиента', color: '#8e24aa' },
    { id: 'done', name: 'Готово', color: '#00a884' },
  ];
  const COLORS = ['#e53935', '#f57c00', '#fbc02d', '#00a884', '#1e88e5', '#8e24aa', '#6d4c41', '#546e7a'];
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const STATUS_MAX = 12;
  const cleanStatuses = (list) => (Array.isArray(list) ? list : [])
    .filter((x, i, a) => x && /^[a-z0-9]{1,16}$/.test(x.id) && norm(x.name) && /^#[0-9a-f]{6}$/i.test(x.color) && a.findIndex((y) => y && y.id === x.id) === i)
    .slice(0, STATUS_MAX).map((x) => ({ id: x.id, name: norm(x.name).slice(0, 24), color: x.color }));
  const load = () => { try { const m = JSON.parse(localStorage.getItem(KEY)); if (m && m.chats) return m; } catch (e) { /* new */ } return { chats: {}, labels: [] }; };
  // Hivo WA keeps a copy (for the backup file and a fresh profile), given here at start
  const kept = (function () { try { return window.parent.__hvHost.meta(); } catch (e) { return null; } })();
  const hadOwn = !!localStorage.getItem(KEY);
  let meta = hadOwn || !kept || !kept.chats ? load() : { chats: kept.chats, labels: kept.labels || [] };
  // the statuses are one set for all accounts: the newest wins (statusesAt), the app gives it to every page
  const statuses = () => (meta.statuses && meta.statuses.length ? meta.statuses : FIRST_STATUSES);
  const statusOf = (id) => statuses().find((x) => x.id === id);
  const takeStatuses = (list, at) => {
    const c = cleanStatuses(list);
    if (!c.length || !(at > (meta.statusesAt || 0))) return false;
    meta.statuses = c; meta.statusesAt = at;
    return true;
  };
  if (kept && takeStatuses(kept.statuses, kept.statusesAt)) { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch (e) { /* full */ } }
  // after every change the copy goes to Hivo WA through the title (main.rs puts nothing on screen)
  let reportTimer = 0;
  const report = () => {
    clearTimeout(reportTimer);
    reportTimer = setTimeout(() => {
      const t = document.title;
      if (t.startsWith('\u2063')) { report(); return; }
      const text = '\u2063HVM:' + JSON.stringify(meta);
      if (window.__hvSay && window.__hvSay(text)) return; // too long for a title (guard.rs)
      document.title = text;
      setTimeout(() => { if (document.title.startsWith('\u2063HVM:')) document.title = t; }, 30);
    }, 1200);
  };
  // WhatsApp keys some chats «…@lid», which is not a phone number: the number comes from WhatsApp's own table
  // and is kept with the chat's marks (`tel`), the broadcast picks people by it. True when one was added.
  const addTels = () => {
    let added = false;
    for (const [key, r] of Object.entries(meta.chats)) {
      if (r.tel || !key.endsWith('@lid')) continue;
      let pn = null;
      try { pn = window.require('WAWebApiContact').getPhoneNumber(window.require('WAWebWidFactory').createWid(key)); } catch (e) { pn = null; } // still loading, or moved
      if (!pn) { try { pn = store().Chat.get(key).contact.phoneNumber; } catch (e) { pn = null; } }
      if (pn && /^\d{8,15}$/.test(pn.user)) { r.tel = pn.user; added = true; }
    }
    return added;
  };
  const save = () => { countsAt = 0; addTels(); try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch (e) { /* full */ } report(); draw(); };
  if (!hadOwn && kept && kept.chats) { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch (e) { /* full */ } }
  else if (Object.keys(meta.chats).length && JSON.stringify(kept) !== JSON.stringify(meta)) report();
  // «Восстановить из файла»: the file's labels and notes replace these
  window.__hvMetaRestore = (m) => {
    if (!m || !m.chats) return;
    // the statuses here stay, those only the file has are added: its chats may have them
    const own = statuses(); const more = cleanStatuses(m.statuses).filter((x) => !own.some((y) => y.id === x.id));
    const list = more.length ? cleanStatuses(own.concat(more)) : meta.statuses;
    meta = { chats: m.chats, labels: m.labels || [], ...(list ? { statuses: list, statusesAt: more.length ? Date.now() : meta.statusesAt } : {}) };
    save();
  };
  // another account changed the statuses
  window.__hvStatusesSet = (list, at) => { if (takeStatuses(list, at)) save(); };
  window.__hvMeta = () => meta; // «Входящие» and tests read it
  // Сортировка чатов (Hivo WA settings): rules top to bottom, then time; off = WhatsApp's own list
  let sortCfg = (function () { try { return window.parent.__hvHost.sort(); } catch (e) { return { enabled: false, rules: [] }; } })();
  window.__hvSortSet = (c) => { sortCfg = c; draw(); };
  const dark = () => document.body.classList.contains('dark') || (!document.body.classList.contains('light') && matchMedia('(prefers-color-scheme: dark)').matches);
  const pal = () => (dark()
    ? { bg: '#111b21', bar: '#1f2c34', fg: '#e9edef', mut: '#8696a0', line: '#2a3942', pop: '#233138', hov: 'rgba(134,150,160,.15)', note: '#3b3522', noteFg: '#f1e3b0' }
    : { bg: '#fff', bar: '#f7f8fa', fg: '#111b21', mut: '#667781', line: '#e9edef', pop: '#fff', hov: 'rgba(11,20,26,.06)', note: '#fff6d6', noteFg: '#54471a' });

  // ---- which chat is open
  const headerName = () => {
    const h = document.querySelector('#main header');
    if (!h) return '';
    const c = Array.from(h.querySelectorAll('span[title], span[dir="auto"], b')).map((x) => norm(x.getAttribute('title') || x.textContent))
      .find((x) => x && !/^(в сети|online|печатает|typing|был|была|last seen|нажмите|click here)/i.test(x));
    return c || '';
  };
  const activeId = () => {
    try { const C = window.require && window.require('WAWebCollections'); const a = C && C.Chat && C.Chat.getActive && C.Chat.getActive(); return a && a.id ? String(a.id._serialized || a.id) : ''; } catch (e) { return ''; }
  };
  // names that several chats share: by the name alone nothing says which one a list row is, so such
  // rows get no marks (another person's status would be worse than none); the open chat is known by its id
  let twinsAt = 0; let twinsSet = new Set();
  const twins = () => {
    if (Date.now() - twinsAt < 4000) return twinsSet;
    const seen = new Set(); const two = new Set();
    const add = (n) => { if (!n) return; if (seen.has(n)) two.add(n); seen.add(n); };
    const st = store();
    if (st) for (const chat of models(st.Chat)) { if (chat && chat.id) add(titleOf(chat)); }
    else rows().forEach((r) => add(rowName(r)));
    twinsAt = Date.now(); twinsSet = two;
    return two;
  };
  const titleOf = (chat) => norm(chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.pushname)) || '') || ('+' + (chat.id.user || ''));
  // the name from WhatsApp's own data: its header changes with the site, the strip must not go with it
  const activeName = () => { const st = store(); try { const a = st && st.Chat.getActive && st.Chat.getActive(); return a && a.id ? titleOf(a) : ''; } catch (e) { return ''; } };
  // where the marks of a chat are kept; one first marked by name keeps its data once its id is known
  const markKey = (key, name) => {
    if (twins().has(name)) return key;
    if (!key.startsWith('n:')) {
      if (!meta.chats[key] && meta.chats['n:' + name]) { meta.chats[key] = meta.chats['n:' + name]; delete meta.chats['n:' + name]; }
      return key;
    }
    const same = Object.keys(meta.chats).filter((k) => meta.chats[k].name === name);
    return same.length === 1 ? same[0] : key;
  };
  const current = () => {
    const name = activeName() || headerName();
    if (!name) return null;
    const id = activeId();
    return { key: markKey(id || 'n:' + name, name), name };
  };
  const rec = (c) => meta.chats[c.key] || { name: c.name, status: '', labels: [], note: '' };
  const put = (c, r) => {
    r.name = c.name; r.at = Date.now();
    if (!r.status && !r.labels.length && !r.note && !r.remind) delete meta.chats[c.key]; else meta.chats[c.key] = r;
    save();
  };
  const labelColor = (n) => (meta.labels.find((l) => l.name === n) || {}).color || '#546e7a';

  // ---- small helpers for our own elements
  const el = (tag, style, text) => { const e = document.createElement(tag); if (style) e.setAttribute('style', style); if (text != null) e.textContent = text; return e; };
  // white on a filled chip and coloured text on a tint: both keep a contrast of 4.5:1 or more
  const fillOf = (c) => `color-mix(in srgb, ${c} 74%, #000)`;
  const inkOf = (c) => `color-mix(in srgb, ${c} 50%, ${dark() ? '#fff' : '#000'})`;
  // our own line icons (the family's), drawn node by node: the page may forbid innerHTML
  const ICONS = {
    note: ['M5 4h14v10l-5 6H5z', 'M14 20v-6h5', 'M8.5 9h7'],
    bell: ['M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M12 9v4.5l2.8 1.8', 'M4 5.5 6.5 3.5', 'M20 5.5 17.5 3.5'],
    pin: ['M9 4h6l-1 6 3 3v2H7v-2l3-3z', 'M12 15v5'],
    check: ['M5 12.5l4.5 4.5L19 7.5'],
    up: ['M7 14l5-5 5 5'],
    close: ['M7 7l10 10', 'M17 7 7 17'],
    down: ['M7 10l5 5 5-5'],
    sort: ['M8 5v14', 'M4.5 15.5 8 19l3.5-3.5', 'M16 19V5', 'M12.5 8.5 16 5l3.5 3.5'],
  };
  const icon = (name, size) => {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    s.style.flex = 'none';
    for (const d of ICONS[name]) { const q = document.createElementNS(NS, 'path'); q.setAttribute('d', d); s.append(q); }
    return s;
  };
  const chip = (text, color, solid) => el('span', `display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 9px;border-radius:11px;font-size:12px;font-weight:500;white-space:nowrap;cursor:pointer;${solid ? `background:${fillOf(color)};color:#fff` : `background:${color}22;color:${inkOf(color)}`}`, text);
  const tinyOn = (bg) => (text, color, solid, ic) => {
    const s = el('span', `flex:none;display:inline-flex;align-items:center;gap:3px;height:18px;padding:0 7px;border-radius:9px;font:700 11px/18px Nunito,system-ui,-apple-system,'Segoe UI',sans-serif;white-space:nowrap;${solid ? `background:${fillOf(color)};color:#fff` : `background:color-mix(in srgb, ${color} 16%, ${bg});color:${inkOf(color)}`}`);
    if (ic) s.append(icon(ic, 12));
    s.append(el('span', 'min-width:0;overflow:hidden;text-overflow:ellipsis', text));
    return s;
  };
  // ---- a small menu under its button: comes in softly, ↑ ↓ Home End move, Enter chooses, Esc closes
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const EASE = 'cubic-bezier(.22,1,.36,1)';
  let pop = null;
  let popFrom = null; let popBack = null;
  const closePop = () => {
    const box = pop; if (!box) return;
    pop = null;
    const inside = box.contains(document.activeElement);
    if (popFrom && popFrom.isConnected) popFrom.setAttribute('aria-expanded', 'false');
    if (inside) {
      const back = popBack && popBack.isConnected && popBack !== document.body ? popBack : popFrom;
      if (back && back.isConnected) back.focus({ preventScroll: true });
    }
    if (calm() || !box.animate) { box.remove(); return; }
    box.style.pointerEvents = 'none';
    box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-in', fill: 'forwards' }).finished.then(() => box.remove(), () => box.remove());
  };
  const popItems = () => (pop ? Array.from(pop.querySelectorAll('[role^=menuitem], button, input, textarea')) : []);
  const popup = (anchor, build, label) => {
    // the same menu again after a choice in it (labels): stays where it is, without coming in anew
    const again = !!pop && pop.dataset.label === label;
    const focused = again ? popItems().indexOf(document.activeElement) : -1;
    const p = pal();
    if (again) {
      pop.textContent = ''; build(pop, p);
      pop.style.top = Math.max(8, Math.min(parseFloat(pop.style.top), innerHeight - pop.offsetHeight - 8)) + 'px'; // it may have grown
      if (focused >= 0) (popItems()[focused] || pop).focus();
      return;
    }
    closePop(); popFrom = anchor; popBack = document.activeElement;
    pop = el('div', `position:fixed;z-index:2147483000;min-width:220px;max-width:340px;box-sizing:border-box;padding:6px;border-radius:12px;background:${p.pop};color:${p.fg};box-shadow:0 8px 28px rgba(11,20,26,.26);font:14px/1.35 Nunito,system-ui,-apple-system,'Segoe UI',sans-serif`);
    pop.dataset.label = label;
    pop.setAttribute('aria-label', label);
    pop.addEventListener('mousedown', (e) => e.stopPropagation());
    build(pop, p);
    pop.setAttribute('role', pop.querySelector('input, textarea') ? 'dialog' : 'menu');
    anchor.setAttribute('aria-expanded', 'true');
    document.body.append(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - pop.offsetHeight - 8)) + 'px';
    pop.style.transformOrigin = '16px 0';
    if (!calm() && pop.animate) pop.animate([{ opacity: 0, transform: 'translateY(-6px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE });
  };
  document.addEventListener('mousedown', (e) => { if (pop && !pop.contains(e.target)) closePop(); }, true);
  document.addEventListener('keydown', (e) => {
    if (!pop) return;
    // next to the messenger's own menu the keys are its own, until ours is entered
    if (pop.dataset.row && !pop.contains(document.activeElement)) { if (e.key === 'Escape') closePop(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(); return; }
    const inside = pop.contains(document.activeElement);
    if (e.key === 'Tab' && !inside) { closePop(); return; }
    if (!/^(ArrowDown|ArrowUp|Home|End|Tab)$/.test(e.key)) return;
    const typing = inside && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (typing && e.key !== 'Tab' && !(document.activeElement.type === 'text' && /^Arrow/.test(e.key))) return;
    const list = popItems(); if (!list.length) return;
    e.preventDefault(); e.stopPropagation();
    const i = list.indexOf(document.activeElement);
    const back = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey);
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : i < 0 ? (back ? list.length - 1 : 0) : (i + (back ? -1 : 1) + list.length) % list.length;
    list[n].focus();
  }, true);
  // the strip of a narrow chat scrolls sideways: a mouse does it with its wheel or by pulling the row, a finger
  // and a touchpad by themselves. The strip may be redrawn meanwhile, so the row is looked up each time.
  const laneOf = () => document.querySelector('#hv-lb [data-lane]');
  const laneEdge = (lane) => {
    const l = lane.scrollLeft > 1; const r = lane.scrollLeft < lane.scrollWidth - lane.clientWidth - 1;
    const m = l || r ? `linear-gradient(90deg,${l ? 'transparent,#000 24px' : '#000'},${r ? '#000 calc(100% - 24px),transparent' : '#000'})` : '';
    lane.style.webkitMaskImage = m; lane.style.maskImage = m;
  };
  const pull = (e, act) => {
    const x0 = e.clientX; let from = null;
    const move = (m) => {
      if (!(m.buttons & 1)) { end(); return; }
      const lane = laneOf(); if (!lane) return;
      if (from === null) { if (Math.abs(m.clientX - x0) < 5) return; from = lane.scrollLeft; }
      m.preventDefault();
      lane.scrollLeft = from - (m.clientX - x0);
    };
    const up = () => { const still = from === null; end(); if (still && act) act(); };
    const end = () => { removeEventListener('mousemove', move, true); removeEventListener('mouseup', up, true); };
    addEventListener('mousemove', move, true); addEventListener('mouseup', up, true);
  };
  const sideScroll = (lane) => {
    lane.dataset.lane = '';
    lane.addEventListener('wheel', (e) => {
      if (e.ctrlKey || lane.scrollWidth <= lane.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      lane.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? lane.clientWidth : 1);
      e.preventDefault(); e.stopPropagation();
    }, { passive: false });
    lane.addEventListener('mousedown', (e) => { if (!e.button && lane.scrollWidth > lane.clientWidth) { e.preventDefault(); pull(e, null); } });
    lane.addEventListener('scroll', () => laneEdge(lane), { passive: true });
  };
  // a button of ours: the mouse acts on press (the message field keeps its focus), the keyboard on Enter or Space
  const press = (b, act, menu) => {
    b.addEventListener('mousedown', (e) => {
      if (e.button) return;
      e.preventDefault(); e.stopPropagation();
      // in a row that scrolls the press may be the start of a pull: there the button acts on release
      const lane = b.closest('[data-lane]');
      if (lane && lane.scrollWidth > lane.clientWidth) pull(e, act); else act();
    });
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation(); act();
      if (menu && pop && !pop.contains(document.activeElement)) { const first = popItems()[0]; if (first) first.focus(); }
    });
    if (b.tagName !== 'BUTTON') { b.tabIndex = 0; b.setAttribute('role', 'button'); }
    if (menu) { b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false'); }
    return b;
  };
  // Ctrl+K: Hivo WA's account finder (main.rs reads the title, then the title is put back)
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.code !== 'KeyK' || !e.isTrusted) return;
    e.preventDefault(); e.stopPropagation();
    const t = document.title;
    if (t.startsWith('\u2063')) return;
    document.title = '\u2063HVK:' + Date.now();
    setTimeout(() => { if (document.title.startsWith('\u2063HVK:')) document.title = t; }, 30);
  }, true);
  const item = (p, text, dot, on, click) => {
    const r = el('div', 'display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:8px;cursor:pointer');
    if (dot) r.append(el('span', `width:10px;height:10px;border-radius:50%;flex:none;background:${dot};transform:translateY(-.9px)`));
    r.append(el('span', 'flex:1', text));
    if (on) { const ok = el('span', 'display:flex;color:#00a884'); ok.append(icon('check', 18)); r.append(ok); }
    r.onmouseenter = () => { r.style.background = p.hov; }; r.onmouseleave = () => { r.style.background = ''; };
    r.onfocus = r.onmouseenter; r.onblur = r.onmouseleave;
    press(r, click);
    r.setAttribute('role', on == null ? 'menuitem' : 'menuitemcheckbox');
    if (on != null) r.setAttribute('aria-checked', String(!!on));
    return r;
  };

  // ---- the strip under the header
  const statusItems = (box, p, a, c, then = (f) => f) => {
    const r = rec(c);
    statuses().forEach((s) => box.append(item(p, s.name, s.color, r.status === s.id, then(() => { r.status = r.status === s.id ? '' : s.id; put(c, r); closePop(); }))));
    if (r.status) box.append(item(p, 'Убрать статус', '', null, then(() => { r.status = ''; put(c, r); closePop(); })));
    const own = () => statuses().map((x) => ({ ...x }));
    if (statuses().length < STATUS_MAX) box.append(item(p, '+ Свой статус', '', null, then(() => { const list = own(); const i = statusAdd(list); statusEdit(a, list); focusStatus(i); })));
    const edit = item(p, 'Изменить статусы…', '', null, then(() => statusEdit(a, own())));
    edit.style.color = p.mut; box.append(edit);
  };
  const statusMenu = (a, c) => popup(a, (box, p) => statusItems(box, p, a, c), 'Статус диалога');
  // a new status without a name yet, before «Готово»; its place in the list
  const statusAdd = (list) => {
    const used = list.map((x) => x.color);
    const end = list.findIndex((x) => x.id === 'done');
    const at = end < 0 ? list.length : end;
    list.splice(at, 0, { id: 's' + Date.now().toString(36), name: '', color: COLORS.find((x) => !used.includes(x)) || COLORS[0] });
    return at;
  };
  const focusStatus = (i) => setTimeout(() => { const f = pop && pop.querySelectorAll('input')[i]; if (f) f.focus(); }, 0);
  // «Изменить статусы»: name, colour, order, add and delete; one set for all accounts
  const statusEdit = (a, list) => popup(a, (box, p) => {
    box.style.width = '320px'; box.style.maxHeight = 'calc(100vh - 16px)'; box.style.overflowY = 'auto';
    box.append(el('div', `padding:4px 6px 6px;font-size:12px;color:${p.mut}`, 'Одни и те же статусы во всех аккаунтах. Чаты с последним, «Готово», уходят из «Входящих».'));
    const again = () => statusEdit(a, list);
    const small = (label, content, act, off) => {
      const b = el('button', `flex:none;width:28px;height:30px;border:0;border-radius:8px;padding:0;background:none;color:${p.mut};font:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;${off ? 'visibility:hidden' : ''}`);
      b.append(content); b.title = label; b.setAttribute('aria-label', label);
      b.onmouseenter = () => { b.style.background = p.hov; }; b.onmouseleave = () => { b.style.background = 'none'; };
      return press(b, act);
    };
    list.forEach((s, i) => {
      const row = el('div', 'display:flex;align-items:center;gap:2px;padding:2px 0');
      const dot = el('span', `width:14px;height:14px;border-radius:50%;background:${s.color}`);
      row.append(small('Сменить цвет', dot, () => { s.color = COLORS[(COLORS.indexOf(s.color) + 1) % COLORS.length]; dot.style.background = s.color; }));
      const inp = el('input', `flex:1;min-width:0;height:30px;box-sizing:border-box;border:1px solid ${p.line};border-radius:8px;padding:0 9px;background:transparent;color:${p.fg};font:inherit;outline:0`);
      inp.value = s.name; inp.maxLength = 24; inp.placeholder = 'Название статуса'; inp.setAttribute('aria-label', 'Название статуса');
      inp.addEventListener('input', () => { s.name = inp.value; });
      inp.addEventListener('keydown', (e) => { if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); keep(); } });
      row.append(inp);
      row.append(small('Выше', icon('up', 16), () => { list.splice(i - 1, 2, s, list[i - 1]); again(); }, !i || s.id === 'done'));
      row.append(small('Удалить', icon('close', 16), () => { list.splice(i, 1); again(); }, s.id === 'done'));
      box.append(row);
    });
    const keep = () => {
      const next = cleanStatuses(list); if (!next.length) return;
      meta.statuses = next; meta.statusesAt = Math.max(Date.now(), (meta.statusesAt || 0) + 1);
      closePop(); save();
      // the iPhone shell gives them to the other accounts itself
      try { const h = window.parent !== window && window.parent.__hvHost; if (h && h.statuses) h.statuses(next, meta.statusesAt); } catch (e) { /* not ours */ }
    };
    const row = el('div', 'display:flex;justify-content:space-between;gap:6px;padding-top:6px');
    const add = el('button', `border:0;border-radius:8px;padding:7px 10px;background:none;color:${p.fg};font:inherit;font-weight:500;cursor:pointer;${list.length < STATUS_MAX ? '' : 'visibility:hidden'}`, '+ Статус');
    press(add, () => { const i = statusAdd(list); again(); focusStatus(i); });
    const ok = el('button', 'border:0;border-radius:8px;padding:7px 14px;background:#008069;color:#fff;font:inherit;font-weight:500;cursor:pointer', 'Сохранить');
    press(ok, keep);
    row.append(add, ok); box.append(row);
  }, 'Статусы');
  const labelMenu = (a, c) => popup(a, (box, p) => {
    const r = rec(c);
    box.append(el('div', `padding:4px 10px 6px;font-size:12px;color:${p.mut}`, 'Метки этого чата'));
    meta.labels.forEach((l) => box.append(item(p, l.name, l.color, r.labels.includes(l.name), () => {
      r.labels = r.labels.includes(l.name) ? r.labels.filter((x) => x !== l.name) : r.labels.concat(l.name); put(c, r); labelMenu(a, c);
    })));
    const row = el('div', 'display:flex;gap:6px;padding:6px 4px 2px');
    const inp = el('input', `flex:1;min-width:0;height:30px;border:1px solid ${p.line};border-radius:8px;padding:0 9px;background:transparent;color:${p.fg};font:inherit;outline:0`);
    inp.placeholder = 'Новая метка'; inp.maxLength = 24;
    const add = () => {
      const n = norm(inp.value); if (!n) return;
      if (!meta.labels.some((l) => l.name === n)) meta.labels.push({ name: n, color: COLORS[meta.labels.length % COLORS.length] });
      if (!r.labels.includes(n)) r.labels.push(n);
      put(c, r); labelMenu(a, c);
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); add(); } });
    const b = el('button', 'border:0;border-radius:8px;padding:0 12px;background:#008069;color:#fff;font:inherit;font-weight:500;cursor:pointer', 'Добавить');
    press(b, add);
    row.append(inp, b); box.append(row);
    setTimeout(() => inp.focus(), 0);
  }, 'Метки этого чата');
  const noteEdit = (a, c) => popup(a, (box, p) => {
    const r = rec(c);
    box.style.width = '320px';
    box.append(el('div', `padding:4px 6px 6px;font-size:12px;color:${p.mut}`, 'Заметка видна только вам'));
    const t = el('textarea', `display:block;width:100%;box-sizing:border-box;min-height:90px;resize:vertical;border:1px solid ${p.line};border-radius:8px;padding:8px;background:transparent;color:${p.fg};font:inherit;outline:0`);
    t.value = r.note || ''; t.maxLength = 1000;
    const row = el('div', 'display:flex;justify-content:flex-end;gap:6px;padding-top:6px');
    const ok = el('button', 'border:0;border-radius:8px;padding:7px 14px;background:#008069;color:#fff;font:inherit;font-weight:500;cursor:pointer', 'Сохранить');
    const keep = () => { r.note = t.value.trim(); put(c, r); closePop(); };
    press(ok, keep);
    t.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) keep(); });
    row.append(ok); box.append(t, row);
    setTimeout(() => t.focus(), 0);
  }, 'Заметка');
  // ---- Напоминание по чату (as in Hivogram and Hivo Space): Hivo WA shows it as a Windows notification
  // at its time (remind.rs), the strip keeps it until it is removed
  const two = (n) => String(n).padStart(2, '0');
  const whenText = (at) => {
    const d = new Date(at); const now = new Date();
    const day = d.toDateString() === now.toDateString() ? 'сегодня' : d.toDateString() === new Date(now.getTime() + 864e5).toDateString() ? 'завтра' : `${d.getDate()}.${two(d.getMonth() + 1)}`;
    return `${day} ${d.getHours()}:${two(d.getMinutes())}`;
  };
  // in the chat list: «17:00» today, «завтра 9:00», «23.12 9:00»
  const remindShort = (at) => whenText(at).replace(/^сегодня /, '');
  const noteLine = (n) => String(n || '').split('\n')[0].trim().slice(0, 80);
  // the note's first words as a chip that gives way first when the row is short
  const noteChip = (tiny, note, color, max) => {
    const n = tiny(noteLine(note), color, false, 'note');
    Object.assign(n.style, { flex: '0 1 auto', minWidth: '34px', maxWidth: max + 'px', overflow: 'hidden', textOverflow: 'ellipsis', fontStyle: 'italic' });
    n.title = note; n.dataset.note = '1';
    return n;
  };
  const remindEdit = (a, c) => popup(a, (box, p) => {
    const r = rec(c);
    box.style.width = '300px';
    box.append(el('div', `padding:4px 6px 6px;font-size:12px;color:${p.mut}`, 'Напомнить об этом чате'));
    const set = (at) => { r.remind = { at, text: norm(t.value).slice(0, 300) }; put(c, r); closePop(); };
    const at = (h, m, addDays) => { const d = new Date(); d.setDate(d.getDate() + addDays); d.setHours(h, m, 0, 0); return d.getTime(); };
    [['Через 1 час', () => Date.now() + 36e5], ['Через 3 часа', () => Date.now() + 3 * 36e5], ['Завтра в 10:00', () => at(10, 0, 1)], ['Через неделю', () => at(10, 0, 7)]]
      .forEach(([n, f]) => box.append(item(p, n, '', null, () => set(f()))));
    const own = el('div', `padding:8px 10px 0;font-size:12px;color:${p.mut}`, 'Своё время');
    const row = el('div', 'display:flex;gap:6px;padding:4px 4px 2px');
    const dt = el('input', `flex:1;min-width:0;height:30px;border:1px solid ${p.line};border-radius:8px;padding:0 6px;background:transparent;color:${p.fg};font:inherit;outline:0`);
    dt.type = 'datetime-local';
    const base = new Date(r.remind ? r.remind.at : Date.now() + 36e5);
    dt.value = `${base.getFullYear()}-${two(base.getMonth() + 1)}-${two(base.getDate())}T${two(base.getHours())}:${two(base.getMinutes())}`;
    const ok = el('button', 'border:0;border-radius:8px;padding:0 12px;background:#008069;color:#fff;font:inherit;font-weight:500;cursor:pointer', 'OK');
    dt.setAttribute('aria-label', 'Своё время');
    press(ok, () => {
      const v = new Date(dt.value).getTime();
      if (v > Date.now()) { set(v); return; }
      own.textContent = 'Это время уже прошло, выберите позже'; own.style.color = '#e53935'; own.setAttribute('role', 'alert');
    });
    row.append(dt, ok);
    const t = el('input', `display:block;width:100%;box-sizing:border-box;height:30px;margin-top:6px;border:1px solid ${p.line};border-radius:8px;padding:0 9px;background:transparent;color:${p.fg};font:inherit;outline:0`);
    t.placeholder = 'О чём напомнить (необязательно)'; t.maxLength = 300; t.value = (r.remind && r.remind.text) || '';
    [dt, t].forEach((x) => x.addEventListener('keydown', (e) => e.stopPropagation()));
    box.append(own, row, t);
    if (r.remind) box.append(item(p, 'Убрать напоминание', '', null, () => { delete r.remind; put(c, r); closePop(); }));
  }, 'Напоминание');
  const btn = (p, text) => {
    const b = el('button', `border:0;background:none;font:inherit;font-size:13px;font-weight:500;color:${p.mut};padding:4px 8px;border-radius:12px;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:3px`, text);
    b.onmouseenter = () => { b.style.background = p.hov; }; b.onmouseleave = () => { b.style.background = ''; };
    return b;
  };
  // what this page knows of the open chat: WhatsApp's own data, as autoreply.js reads it
  const aiActive = () => {
    const st = store(); if (!st) return null;
    try { if (st.Chat.getActive) return st.Chat.getActive() || null; } catch (e) { /* older */ }
    return models(st.Chat).find((x) => x.active) || null;
  };
  const AI_SYSTEM = new Set(['e2e_notification', 'notification', 'notification_template', 'gp2', 'protocol', 'debug', 'unknown', 'pinned_message', 'keep_in_chat', 'reaction', 'poll_update', 'call_log', 'revoked', 'ciphertext']);
  const aiRaw = () => { const chat = aiActive(); return chat ? models(chat.msgs).filter((m) => m && m.id && !AI_SYSTEM.has(m.type) && !m.isNotification) : []; };
  const aiWho = (m) => { const s = m.senderObj; return norm((s && (s.name || s.formattedName || s.pushname)) || m.notifyName || ''); };
  const aiMsgs = () => aiRaw().slice(-30).map((m) => {
    const said = String((m.type === 'chat' ? m.body : m.caption) || '').trim();
    const text = m.type === 'chat' ? said : '[' + (MEDIA[m.type] || 'Вложение') + ']' + (said ? ' ' + said : '');
    return { out: !!m.id.fromMe, who: aiWho(m).slice(0, 60), text: text.slice(0, 1200) };
  }).filter((m) => m.text);
  // false = the field has the user's own text (only with `ifEmpty`) or is not there
  const aiPut = (text, ifEmpty) => {
    const list = document.querySelectorAll('#main footer [contenteditable="true"]'); const f = list[list.length - 1];
    if (!f || (ifEmpty && norm(f.innerText)) || !window.__hvPut) return false;
    window.__hvPut(f, text);
    return true;
  };
  const aiVoices = () => aiRaw().filter((m) => m.type === 'ptt').slice(-3).reverse().map((m) => {
    const d = new Date((m.t || 0) * 1000);
    return { m, label: (m.id.fromMe ? 'ваше, ' : '') + two(d.getHours()) + ':' + two(d.getMinutes()) };
  });
  // the sound of a voice message: what the page already has, else WhatsApp downloads and decrypts it
  const aiAudio = async ({ m }) => {
    const ready = () => { let b = m.mediaData && m.mediaData.mediaBlob; if (b && b.forceToBlob) b = b.forceToBlob(); return b instanceof Blob && b.size ? b : null; };
    let blob = null; try { blob = ready(); } catch (e) { blob = null; }
    if (!blob) {
      try { if (m.downloadMedia) await m.downloadMedia({ downloadEvenIfExpensive: true, rmrReason: 1 }); blob = ready(); } catch (e) { blob = null; }
    }
    if (!blob) {
      try {
        const mod = window.require('WAWebDownloadManager'); const dm = mod && (mod.downloadManager || mod.default || mod);
        const data = await dm.downloadAndMaybeDecrypt({ directPath: m.directPath, encFilehash: m.encFilehash, filehash: m.filehash, mediaKey: m.mediaKey, mediaKeyTimestamp: m.mediaKeyTimestamp, type: m.type, signal: new AbortController().signal });
        blob = new Blob([data]);
      } catch (e) { blob = null; }
    }
    if (!blob || !blob.size) throw new Error('Не получилось взять голосовое со страницы. Прослушайте его один раз и попробуйте снова.');
    if (blob.size > 10485760) throw new Error('Голосовое слишком длинное: больше 10 МБ.');
    const url = await new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(String(r.result)); r.onerror = () => no(new Error('Голосовое не прочиталось.')); r.readAsDataURL(blob); });
    return { mime: String(m.mimetype || blob.type || 'audio/ogg').split(';')[0], audio: url.slice(url.indexOf(',') + 1) };
  };
  // ---- «ИИ»: a draft of an answer, the chat in short, a translation, a voice message as text. The page only reads
  // the messages; the request goes from Hivo WA with the key and the model of «Автоответы» (aihelp.rs),
  // and nothing is sent to the chat: a draft waits in the message field.
  const aiWait = new Map();
  window.__hvAiDone = (nonce, ok, text) => { const f = aiWait.get(nonce); if (f) { aiWait.delete(nonce); f(!!ok, String(text || '')); } };
  const aiAsk = (job) => new Promise((yes, no) => {
    let host = null; try { host = window.parent !== window && window.parent.__hvHost; } catch (e) { host = null; }
    if (host && host.ai) { host.ai(window.__hvAccount, job).then(yes, no); return; } // iPhone: the shell around the page
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
    const stop = setTimeout(() => window.__hvAiDone(nonce, false, 'ИИ не ответил. Попробуйте ещё раз.'), 100000);
    aiWait.set(nonce, (ok, text) => { clearTimeout(stop); if (ok) yes(text); else no(new Error(text)); });
    const text = '\u2063HVQ:' + nonce + ':' + JSON.stringify(job);
    if (window.__hvSay && window.__hvSay(text)) return; // too long for a title (guard.rs)
    const say = (n) => {
      const t = document.title;
      if (t.startsWith('\u2063') && n) { setTimeout(() => say(n - 1), 60); return; } // another module reports now
      document.title = text;
      setTimeout(() => { if (document.title === text) document.title = t; }, 30);
    };
    say(20);
  });
  const AI_LABEL = 'Помощь ИИ';
  const aiButton = (p, text, main) => el('button', `border:0;border-radius:8px;padding:7px 14px;font:inherit;font-weight:500;cursor:pointer;${main ? 'background:#008069;color:#fff' : `background:${p.hov};color:${p.fg}`}`, text);
  // the answer, or what went wrong, in the same box
  const aiShow = (a, title, text, put) => popup(a, (box, p) => {
    box.style.width = '340px';
    box.append(el('div', `padding:4px 6px 6px;font-size:12px;color:${p.mut}`, title));
    const t = el('div', 'padding:2px 6px 8px;max-height:46vh;overflow-y:auto;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text;cursor:text', text);
    t.setAttribute('role', 'status'); t.tabIndex = -1;
    const row = el('div', 'display:flex;justify-content:flex-end;gap:6px;padding:2px 2px 2px');
    if (put) { const b = aiButton(p, 'Вставить', true); press(b, () => { closePop(); aiPut(text); }); row.append(b); }
    const copy = aiButton(p, 'Скопировать', !put);
    press(copy, () => {
      const done = () => { copy.textContent = 'Скопировано'; };
      const old = () => { const r = document.createRange(); r.selectNodeContents(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); if (document.execCommand('copy')) done(); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, old); else old();
    });
    row.append(copy); box.append(t, row);
  }, AI_LABEL);
  const aiFail = (a, text) => popup(a, (box, p) => {
    box.style.width = '320px';
    const t = el('div', 'padding:8px 8px 10px;overflow-wrap:anywhere', text); t.setAttribute('role', 'alert');
    const row = el('div', 'display:flex;justify-content:flex-end;padding:0 2px 2px');
    const ok = aiButton(p, 'Понятно', true); press(ok, closePop);
    row.append(ok); box.append(t, row);
  }, AI_LABEL);
  // closing the box while the AI thinks drops its answer
  const aiRun = (a, c, title, wait, job, use) => {
    popup(a, (box, p) => {
      box.style.width = '320px';
      const t = el('div', `padding:10px 10px;color:${p.mut}`, wait); t.setAttribute('role', 'status');
      box.append(t);
    }, AI_LABEL);
    const box = pop;
    const here = () => pop === box && box.isConnected;
    const same = () => { const n = current(); return !!n && n.key === c.key; };
    Promise.resolve().then(job).then(aiAsk).then((text) => { if (here()) use(text, same()); }, (e) => { if (here()) aiFail(a, String((e && e.message) || e)); });
  };
  const aiChat = () => { const messages = aiMsgs(); if (!messages.length) throw new Error('В этом чате не нашлось сообщений с текстом.'); return messages; };
  const aiMenu = (a, c) => popup(a, (box, p) => {
    box.style.width = '';
    box.append(item(p, 'Черновик ответа', '', null, () => aiRun(a, c, '', 'Пишу черновик…', () => ({ kind: 'draft', messages: aiChat() }), (text, same) => {
      // never over what the user has typed, never into another chat
      if (same && aiPut(text, true)) closePop(); else aiShow(a, same ? 'Черновик ответа' : 'Черновик для чата «' + c.name + '»', text, same);
    })));
    box.append(item(p, 'Кратко о чате', '', null, () => aiRun(a, c, '', 'Читаю последние сообщения…', () => ({ kind: 'summary', messages: aiChat() }), (text) => aiShow(a, 'Кратко о чате «' + c.name + '»', text))));
    box.append(item(p, 'Перевести на русский', '', null, () => aiRun(a, c, '', 'Перевожу последние сообщения…', () => ({ kind: 'translate', messages: aiChat().slice(-12) }), (text) => aiShow(a, 'Перевод последних сообщений', text))));
    aiVoices().forEach((v) => box.append(item(p, 'Голосовое в текст · ' + v.label, '', null, () => aiRun(a, c, '', 'Расшифровываю голосовое…', async () => ({ kind: 'voice', ...(await aiAudio(v)) }), (text) => aiShow(a, 'Голосовое · ' + v.label, text)))));
    box.append(el('div', `padding:6px 10px 4px;font-size:12px;color:${p.mut}`, 'Модель и ключ из «Автоответов». Сообщения уйдут в выбранный сервис ИИ.'));
  }, AI_LABEL);
  // The strip comes down out of the header when a chat opens, and folds up when the chat has no use for it any more.
  // It has no z-index: what the page lays over the open chat lies over the strip too.
  let folding = null;
  const stripIn = (bar) => { if (bar.animate && !calm()) bar.animate([{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE }); };
  const stripOut = (bar, gone) => {
    bar.removeAttribute('id');
    const done = () => { bar.remove(); if (folding === bar) folding = null; if (gone) gone(); };
    if (!bar.animate || calm() || !bar.getClientRects().length) { done(); return; }
    folding = bar; bar.style.overflow = 'hidden'; bar.style.pointerEvents = 'none';
    const h = bar.offsetHeight + 'px';
    const a = bar.animate([{ height: h, opacity: 1 }, { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
    a.onfinish = done; a.oncancel = done;
  };
  const drawStrip = () => {
    const main = document.querySelector('#main');
    const head = main && main.querySelector('header');
    let bar = document.getElementById('hv-lb');
    const c = head && current();
    if (!c) { if (bar) stripOut(bar); return; }
    const p = pal(); const r = rec(c);
    // a chat put off that is back and now open on screen: done (a minute later, so that its notification came first)
    if (backNow(r) && r.remind.at < Date.now() - 6e4 && document.hasFocus()) { delete r.remind; put(c, r); return; }
    // a very narrow chat: one line of chips to scroll, they must not push the messages out
    const slim = head.clientWidth < 320;
    const sig = JSON.stringify([c.key, r, meta.labels, meta.statusesAt, dark(), slim]);
    if (bar && bar.dataset.sig === sig && bar.previousElementSibling === head) return;
    const fresh = !bar;
    if (!bar) { if (folding) folding.remove(); bar = el('div'); bar.id = 'hv-lb'; }
    if (bar.previousElementSibling !== head) head.after(bar);
    // a redraw of the same chat leaves the row where it was scrolled
    const was = laneOf(); const left = was && bar.dataset.chat === c.key ? was.scrollLeft : 0;
    bar.dataset.sig = sig; bar.dataset.chat = c.key;
    // width 0, at least 100 %: as wide as the chat, never making the chat wider by its own chips
    bar.setAttribute('style', `flex:none;width:0;min-width:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:6px 16px;background:${p.bar};border-bottom:1px solid ${p.line};font:13px/1.35 Nunito,system-ui,-apple-system,"Segoe UI",sans-serif;color:${p.fg};position:relative`);
    bar.textContent = '';
    if (fresh) stripIn(bar);
    const row = el('div', `display:flex;align-items:center;gap:6px;${slim ? 'overflow-x:auto;scrollbar-width:none' : 'flex-wrap:wrap'}`);
    const st = statusOf(r.status);
    const sb = st ? chip(st.name, st.color, true) : btn(p, 'Статус');
    sb.append(icon('down', 14));
    sb.title = 'Статус диалога';
    press(sb, () => statusMenu(sb, c), true);
    if (changed('bar ', c.key, r.status)) popIn(sb);
    row.append(sb);
    r.labels.forEach((n) => { const ch = chip('# ' + n, labelColor(n)); ch.title = 'Изменить метки'; press(ch, () => labelMenu(ch, c), true); row.append(ch); });
    const lb = btn(p, '+ Метка');
    press(lb, () => labelMenu(lb, c), true);
    row.append(lb);
    if (r.remind) {
      const late = r.remind.at <= Date.now();
      const rc = chip(whenText(r.remind.at) + (r.remind.text ? ' · ' + r.remind.text.slice(0, 40) : ''), late ? '#e53935' : '#1e88e5', late);
      rc.prepend(icon('bell', 14));
      rc.title = 'Изменить напоминание';
      press(rc, () => remindEdit(rc, c), true);
      row.append(rc);
    } else { const rb = btn(p, '+ Напомнить'); press(rb, () => remindEdit(rb, c), true); row.append(rb); }
    if (!r.note) { const nb = btn(p, '+ Заметка'); press(nb, () => noteEdit(nb, c), true); row.append(nb); }
    const ab = btn(p, 'ИИ'); ab.title = 'Черновик ответа, кратко о чате, перевод, голосовое в текст'; ab.append(icon('down', 14));
    press(ab, () => aiMenu(ab, c), true);
    row.append(ab);
    if (slim) { sideScroll(row); Array.from(row.children).forEach((x) => { x.style.flex = 'none'; }); }
    bar.append(row);
    if (slim) { row.scrollLeft = left; laneEdge(row); }
    if (r.note) {
      const n = el('div', `display:flex;gap:8px;align-items:flex-start;padding:6px 10px;border-radius:8px;background:${p.note};color:${p.noteFg};cursor:pointer`);
      // whole lines only: three at most, one in a very narrow chat
      n.append(icon('note', 17), el('span', `flex:1;min-width:0;white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${slim ? 1 : 3};overflow:hidden`, r.note));
      n.title = 'Изменить заметку';
      press(n, () => noteEdit(n, c), true);
      bar.append(n);
    }
  };

  // ---- chips in the chat list: our own layer over each row, never inside WhatsApp's nodes
  const rows = () => {
    const all = Array.from(document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"], #list .chat'));
    if (all.length) return all.filter((r) => !all.some((x) => x !== r && x.contains(r)));
    // WhatsApp has renamed its rows: a chat is what is as wide as the list and holds one name
    const side = document.querySelector('#pane-side'); const out = new Set();
    if (side) side.querySelectorAll('span[title]').forEach((s) => {
      if (s.closest('#hv-marks')) return;
      for (let e = s; e && e !== side; e = e.parentElement) if (e.offsetWidth >= side.clientWidth * 0.9) { if (e.offsetHeight >= 48 && e.offsetHeight <= 130) out.add(e); if (e.offsetHeight >= 48) break; }
    });
    return Array.from(out);
  };
  const listRows = rows;
  const rowName = (r) => { const s = r.querySelector('span[title]'); return norm(s ? s.getAttribute('title') : (r.querySelector('.nm') || {}).textContent); };
  // whose marks a row shows, by the name in it. WhatsApp's own data name the chat: the name kept with the marks may
  // be another one (renamed since, or read from the header without its emoji)
  const byName = () => {
    const m = {}; const two = twins(); const st = store();
    const add = (n, r) => { if (n && !two.has(n) && !m[n]) m[n] = r; };
    const all = Object.entries(meta.chats);
    if (st) all.forEach(([k, r]) => { let c = null; try { c = !k.startsWith('n:') && st.Chat.get && st.Chat.get(k); } catch (e) { c = null; } if (c && c.id) add(titleOf(c), r); });
    all.forEach(([, r]) => add(r.name, r));
    return m;
  };
  const rowBg = (row) => {
    // the row itself (a selected or hovered chat) or a box inside that fills it, else what is behind it; never its avatar
    const solid = (c) => c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c); const w = row.offsetWidth * 0.9; const h = row.offsetHeight * 0.75;
    for (let e = row, i = 0; e && i < 7; i++) {
      for (const at of ['::after', '::before', null]) { const c = getComputedStyle(e, at); if ((!at || (c.content !== 'none' && c.position === 'absolute' && parseFloat(c.width) > w && parseFloat(c.height) > h)) && solid(c.backgroundColor) && c.opacity === '1') return c.backgroundColor; }
      e = Array.from(e.children).find((x) => x.offsetWidth > w && x.offsetHeight > h);
    }
    for (let e = row.parentElement; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return pal().bg;
  };
  const hasBadge = (row) => !!row.querySelector('[aria-label*="непрочитан" i], [aria-label*="unread" i], .cnt');
  // the line with the last message: the chips stand on it, not between the lines
  const lastLine = (row) => {
    let best = null;
    for (const e of row.querySelectorAll('span, div, p, small')) {
      const t = norm(e.textContent);
      if (!t || /^\d{1,4}\+?$/.test(t) || Array.from(e.children).some((x) => /^(SPAN|DIV|P|SMALL)$/.test(x.tagName) && norm(x.textContent))) continue;
      const r = e.getBoundingClientRect();
      if (r.width && r.height && r.height < 34 && (!best || r.top > best.top + 4)) best = r;
    }
    return best;
  };
  // the status stands right after the contact's name, before the time; a long name gives way to it
  const byTheName = (row, name, chipEl, bg, into, o) => {
    const text = (e) => norm(e.getAttribute('title') || e.textContent);
    const all = Array.from(row.querySelectorAll('span, div, p, b, small, time'));
    const nm = all.filter((e) => text(e) === name && e.getBoundingClientRect().height < 34).pop();
    if (!nm) return false;
    const own = nm.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(nm);
    const end = Math.min(own.right, rg.getBoundingClientRect().right); const mid = own.top + own.height / 2;
    if (!own.width || end <= own.left) return false;
    let limit = row.getBoundingClientRect().right - 14;
    all.forEach((e) => {
      if (e === nm || nm.contains(e) || e.contains(nm) || !norm(e.textContent)) return;
      const r = e.getBoundingClientRect();
      if (r.width && r.left >= own.left + 20 && r.top < mid && r.bottom > mid && r.height < 34) limit = Math.min(limit, r.left - 6);
    });
    const box = el('div', `position:absolute;box-sizing:border-box;display:flex;align-items:center;height:22px;width:max-content;top:${Math.round(mid - 11 - o.y)}px;max-width:${Math.round(row.offsetWidth * 0.4)}px;overflow:hidden`);
    chipEl.style.flex = '0 1 auto'; chipEl.style.minWidth = '0'; chipEl.style.overflow = 'hidden';
    box.append(chipEl); into.append(box);
    if (end + 8 + box.offsetWidth > limit) {
      Object.assign(box.style, { paddingLeft: '18px', background: `linear-gradient(90deg, transparent, ${bg} 16px)` });
      box.style.left = Math.round(limit - box.offsetWidth - o.x) + 'px';
    } else box.style.left = Math.round(end + 8 - o.x) + 'px';
    return true;
  };
  // only whole chips: first the note keeps just its icon, then the last ones go, the status stays
  const fit = (box) => {
    const over = () => box.scrollWidth > box.clientWidth + 1 || (box.firstElementChild && box.firstElementChild.getBoundingClientRect().left < box.getBoundingClientRect().left);
    const note = box.querySelector('[data-note]');
    if (note && note.offsetWidth < 70) { note.lastElementChild.remove(); note.style.minWidth = '0'; note.style.flex = 'none'; }
    while (over() && box.children.length > 1) (box.children.length > 2 && box.lastElementChild === note ? note.previousElementSibling : box.lastElementChild).remove();
  };
  // Our marks and our own list stand in the same column of the page as its chat list, not over the whole page: the
  // page draws itself in layers of its own, and what lies on the body may be under them. A point without a size
  // before the list holds them; its layer is just above the rows'.
  let host = null;
  const overList = (before, side) => {
    if (!host) { host = el('div'); host.id = 'hv-over'; }
    const next = tabBar && tabBar.isConnected && tabBar.nextElementSibling === before ? tabBar : before;
    if (next ? host.nextElementSibling !== next : host.parentElement !== document.body) { if (next) next.before(host); else document.body.append(host); }
    const z = (e) => parseInt(getComputedStyle(e).zIndex, 10) || 0;
    const top = 1 + Math.max(1, z(side), before ? z(before) : 0, ...listRows().slice(0, 60).map((r) => Math.max(z(r), r.parentElement === side ? 0 : z(r.parentElement))));
    // a drawer or a big menu of the page over the list: ours steps aside
    const b = side.getBoundingClientRect();
    const over = document.elementsFromPoint(b.left + b.width / 2, b.top + b.height / 2).find((e) => !host.contains(e) && !(pop && pop.contains(e)));
    const away = !!over && !side.contains(over) && !over.contains(side);
    const css = `position:absolute;width:0;height:0;margin:0;padding:0;z-index:${top}${away ? ';visibility:hidden' : ''}`;
    if (host.getAttribute('style') !== css) host.setAttribute('style', css);
    const at = host.getBoundingClientRect();
    return { x: at.left, y: at.top };
  };
  // The marks on the rows live inside the scrolling list itself, so they move with it as one: laid over it from
  // outside they followed each scroll a frame later and seemed to float. A point without a size at its top.
  let inner = null;
  // The messenger moves its rows (a new message lifts a chat): the marks go with them in the same frame, and at every
  // frame while a row slides to its new place.
  let watched = null; let ownOn = false; let following = false; let movedAt = 0;
  const follow = () => {
    if (following || ownOn) return;
    following = true;
    requestAnimationFrame(() => {
      following = false; if (ownOn) return;
      try { drawList(); } catch (e) { return; /* the page is changing */ }
      const slides = (e) => !!e.getAnimations && e.getAnimations({ subtree: e !== watched && marked.has(e) }).some((a) => a.playState === 'running');
      if (Date.now() - movedAt < 1000 && Array.from(marked.keys()).some((r) => slides(r) || (r.parentElement !== watched && slides(r.parentElement)))) follow();
    });
  };
  const listEye = new MutationObserver((l) => { if (l.every((m) => inner && inner.contains(m.target))) return; movedAt = Date.now(); follow(); });
  const holdMarks = (side) => {
    const rs = listRows().slice(0, 60);
    let box = side;
    for (let e = rs[0] && rs[0].parentElement; e && e !== document.body; e = e.parentElement) if (/(auto|scroll)/.test(getComputedStyle(e).overflowY)) { box = e; break; }
    if (!inner) { inner = el('div'); inner.id = 'hv-marks'; }
    // the last one in it: the page counts its rows from the start
    if (inner.parentElement !== box) box.append(inner);
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative'; // else it would not scroll with the list
    // just above the rows and what holds them
    const seen = new Set(); let top = 1;
    rs.forEach((r) => { for (let e = r; e && e !== box && !seen.has(e); e = e.parentElement) { seen.add(e); top = Math.max(top, parseInt(getComputedStyle(e).zIndex, 10) || 0); } });
    const css = `position:absolute;left:0;top:0;width:0;height:0;margin:0;padding:0;pointer-events:none;z-index:${top + 1}`;
    if (inner.getAttribute('style') !== css) inner.setAttribute('style', css);
    if (watched !== box) { watched = box; listEye.disconnect(); listEye.observe(box, { childList: true, characterData: true, attributes: true, attributeFilter: ['style'], subtree: true }); }
    const at = inner.getBoundingClientRect();
    return { x: at.left, y: at.top };
  };
  // what was changed by hand just now comes in softly; a row given to another chat while it scrolls does not
  const shown = {};
  const changed = (place, key, st) => { const k = place + key; const was = shown[k]; shown[k] = st || ''; return was !== undefined && was !== shown[k]; };
  const popIn = (e) => { if (e && e.animate && !calm()) e.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE }); };
  let layer = null;
  let marked = new Map(); // row -> its marks
  const clearList = () => { if (layer) layer.textContent = ''; marked = new Map(); };
  const drawList = () => {
    const names = byName();
    const side = listSide();
    const clip = side ? side.getBoundingClientRect() : null;
    if (!side) { clearList(); return; }
    const o = holdMarks(side);
    if (!layer) { layer = el('div'); layer.id = 'hv-lb-list'; }
    if (layer.parentElement !== inner) inner.append(layer);
    const want = [];
    rows().forEach((row) => {
      const r = names[rowName(row)];
      if (!r || (!r.status && !r.labels.length && !r.note && !r.remind)) { changed('list ', rowName(row), ''); return; }
      const b = row.getBoundingClientRect();
      // a screen above and below too: those rows come into view before the next drawing
      if (!clip || b.bottom < clip.top - clip.height || b.top > clip.bottom + clip.height || !b.height) return;
      want.push({ r, b, row });
    });
    // one node a row: a row that moves takes its marks along, only a row that shows something else is drawn again
    const next = new Map(); const all = meta.labels.length + ' ' + (meta.statusesAt || 0);
    want.forEach(({ r, b, row }) => {
      const at = `position:absolute;left:${Math.round(b.left - o.x)}px;top:${Math.round(b.top - o.y)}px;width:0;height:0`;
      const sig = JSON.stringify([r.status, r.labels, r.note, r.remind && [r.remind.at, r.remind.at <= Date.now()], Math.round(b.width), Math.round(b.height), norm(row.textContent), rowBg(row), hasBadge(row), all]);
      const old = marked.get(row); const m = old && old.node.isConnected ? old : { node: el('div'), sig: '', at: '' };
      next.set(row, m);
      if (m.at !== at) { m.at = at; m.node.setAttribute('style', at); }
      if (m.node.parentElement !== layer) layer.append(m.node);
      if (m.sig === sig) return;
      m.sig = sig; const marks = m.node;
      // on the preview line, left of the unread counter, over the end of the preview text (with the row's own background)
      const bg = rowBg(row);
      const line = lastLine(row) || { top: b.top + b.height / 2 + 1, height: 20 };
      const box = el('div', `position:absolute;box-sizing:border-box;display:flex;align-items:center;gap:4px;justify-content:flex-end;height:${Math.round(line.height + 2)}px;max-width:${Math.round(b.width * (r.note ? 0.62 : 0.46))}px;overflow:hidden;padding-left:18px;background:linear-gradient(90deg, transparent, ${bg} 16px);width:max-content;right:${Math.round(b.left - b.right + (hasBadge(row) ? 44 : 14))}px;top:${Math.round(line.top - 1 - b.top)}px`);
      const st = statusOf(r.status);
      const tiny = tinyOn(bg);
      marks.textContent = '';
      const nameChip = st && tiny(st.name, st.color, true);
      if (nameChip && !byTheName(row, rowName(row), nameChip, bg, marks, { x: b.left, y: b.top })) { nameChip.style.flex = 'none'; box.append(nameChip); }
      // one label and a count: the last message stays readable next to them
      r.labels.slice(0, 1).forEach((n) => box.append(tiny(n, labelColor(n))));
      if (r.labels.length > 1) box.append(tiny('+' + (r.labels.length - 1), pal().mut));
      // the note's first words and the reminder's time, read without opening the chat
      if (r.remind) box.append(tiny(remindShort(r.remind.at), r.remind.at <= Date.now() ? '#e53935' : '#1e88e5', r.remind.at <= Date.now(), 'bell'));
      if (r.note) box.append(noteChip(tiny, r.note, pal().mut, 220));
      if (box.children.length) { marks.append(box); fit(box); }
      if (changed('list ', rowName(row), r.status)) popIn(nameChip);
    });
    marked.forEach((m, row) => { if (next.get(row) !== m) m.node.remove(); });
    marked = next;
  };

  // ---- «Входящие»: Hivo WA asks every loaded account for its chats that need an answer
  const store = () => {
    if (window.__hvrStore && window.__hvrStore.Chat) return window.__hvrStore;
    try {
      const coll = window.require && window.require('WAWebCollections');
      let cmd = null; try { cmd = window.require('WAWebCmd'); } catch (e) { cmd = null; }
      if (coll && coll.Chat) { window.__hvrStore = { Chat: coll.Chat, Msg: coll.Msg, Cmd: cmd && (cmd.Cmd || cmd) }; return window.__hvrStore; }
    } catch (e) { /* not ready */ }
    return null;
  };
  const models = (c) => (c && (c.getModelsArray ? c.getModelsArray() : c._models || c.models)) || [];
  const MEDIA = { image: 'Фото', video: 'Видео', document: 'Файл', ptt: 'Голосовое', audio: 'Аудио', sticker: 'Стикер', location: 'Место', vcard: 'Контакт' };
  // every status but «Готово» waits for something
  const isOpen = (id) => id !== 'done' && !!statusOf(id);
  const metaOf = (key, name) => (!key.startsWith('n:') && meta.chats[key]) || (!twins().has(name) && meta.chats['n:' + name]) || null;
  // the status with its name, colour and place in the order, for the lists of the app
  const statusRow = (id) => { const i = statuses().findIndex((x) => x.id === id); return i < 0 ? { status: '' } : { status: id, sn: statuses()[i].name, sc: statuses()[i].color, si: i }; };
  const row = (key, name, unread, last, t, m) => ({
    key, name: name.slice(0, 80), unread, last: norm(last).slice(0, 90), t,
    ...statusRow(m && m.status), labels: ((m && m.labels) || []).map((n) => ({ name: n, color: labelColor(n) })), note: !!(m && m.note),
    nt: m && m.note ? noteLine(m.note) : '', rem: (m && m.remind && m.remind.at) || 0,
    // put off for an hour: only in «Все чаты» until then
    z: later(m), w: !later(m) && (!!unread || backNow(m) || !!(m && (isOpen(m.status) || m.labels.length))),
  });
  // «Входящие» get the chats that wait (w), «Все чаты» every chat: up to 60 of each kind
  const cap = (out) => { out.sort((a, b) => b.t - a.t); return out.filter((r) => r.w).slice(0, 60).concat(out.filter((r) => !r.w).slice(0, 60)); };
  window.__hvInboxScan = () => {
    const st = store(); const out = [];
    if (st) {
      for (const chat of models(st.Chat)) {
        if (!chat || !chat.id || chat.isNewsletter || chat.isBroadcast || chat.archive) continue;
        const key = String(chat.id._serialized || chat.id);
        const name = titleOf(chat);
        const m = metaOf(key, name);
        const unread = Math.max(0, chat.unreadCount || 0);
        const lm = models(chat.msgs).filter((x) => x && x.id && !x.isNotification).pop();
        const last = lm ? (lm.type === 'chat' ? lm.body : (MEDIA[lm.type] || 'Вложение') + (lm.caption ? ': ' + lm.caption : '')) : '';
        out.push(row(key, name, unread, (lm && lm.id.fromMe ? 'Вы: ' : '') + (last || ''), chat.t || 0, m));
      }
    } else {
      // the preview page (no WhatsApp store): its list
      rows().forEach((r, i) => {
        const name = rowName(r); const m = metaOf('n:' + name, name);
        const unread = Number((r.querySelector('.cnt') || {}).textContent) || 0;
        out.push(row('n:' + name, name, unread, (r.querySelector('.msg') || {}).textContent || '', Math.floor(Date.now() / 1000) - i * 1700, m));
      });
    }
    return cap(out);
  };
  window.__hvOpenChat = (key) => {
    const st = store();
    const chat = st && !key.startsWith('n:') && st.Chat.get && st.Chat.get(key);
    if (chat && st.Cmd) {
      try { st.Cmd.openChatBottom({ chat }); return true; } catch (e) { try { st.Cmd.openChatBottom(chat); return true; } catch (e2) { /* below */ } }
    }
    const name = key.startsWith('n:') ? key.slice(2) : ((meta.chats[key] || {}).name || '');
    const same = name ? rows().filter((x) => rowName(x) === name) : [];
    if (same.length !== 1) return false; // none, or several people with this name
    const r = same[0];
    const t = r.querySelector('[role="gridcell"], .nm') || r;
    for (const type of ['mousedown', 'mouseup', 'click']) t.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    return true;
  };

  const keptKey = (key, name) => (!meta.chats[key] && name && meta.chats['n:' + name] && !twins().has(name) ? 'n:' + name : key);
  // WhatsApp's own «read», the same a user's opening of the chat sends (their privacy settings apply)
  const markRead = async (key, name) => {
    const st = store();
    if (!st) { const r = rows().filter((x) => rowName(x) === name); const n = r.length === 1 && r[0].querySelector('.cnt'); if (n) n.remove(); return; } // the preview page
    const chat = st.Chat.get && st.Chat.get(key);
    if (!chat) return;
    if (!(chat.unreadCount > 0)) { if (st.Cmd && st.Cmd.markChatUnread) await st.Cmd.markChatUnread(chat, false); return; } // only marked as unread
    const U = window.require('WAWebUpdateUnreadChatAction');
    let S = null; try { S = window.require('WAWebStreamModel').Stream; } catch (e) { S = null; }
    // a page in the background does not send «read» until WhatsApp counts it as present
    const hidden = document.hidden || !document.hasFocus();
    if (hidden && S && S.markAvailable) S.markAvailable();
    try { await U.sendSeen({ chat, threadId: undefined }); } catch (e) { await U.sendSeen(chat); } // an older WhatsApp took the chat itself
    if (hidden && S && S.markUnavailable) S.markUnavailable();
  };

  // ---- «Прочитано» and «Отложить на 1 ч» in the app's lists (ui/inbox.js), as in Hivogram: a chat put off leaves
  // «Входящие» until its reminder is due (`remind.z`), then it comes back with the notification of a reminder
  const later = (m) => !!(m && m.remind && m.remind.z && m.remind.at > Date.now());
  const backNow = (m) => !!(m && m.remind && m.remind.z && m.remind.at <= Date.now());
  let reading = Promise.resolve();
  window.__hvChatsAct = (list, act) => {
    let changed = false;
    (Array.isArray(list) ? list : []).slice(0, 200).forEach(({ key, name }) => {
      if (!key) return;
      const c = { key: keptKey(key, name || ''), name: name || '' };
      const r = rec(c);
      if (act.startsWith('status:') && (act === 'status:' || statusOf(act.slice(7)))) {
        r.status = act.slice(7); r.name = r.name || c.name; r.at = Date.now(); changed = true;
        if (!r.status && !r.labels.length && !r.note && !r.remind) delete meta.chats[c.key]; else meta.chats[c.key] = r;
      }
      if (act === 'later') { r.remind = { at: Date.now() + 36e5, text: (r.remind && r.remind.text) || '', z: 1 }; r.name = r.name || c.name; r.at = Date.now(); meta.chats[c.key] = r; changed = true; }
      if ((act === 'back' && r.remind && r.remind.z) || (act === 'read' && backNow(r))) {
        delete r.remind; changed = true;
        if (!r.status && !r.labels.length && !r.note) delete meta.chats[c.key];
      }
      // one after another, with a pause: hundreds of chats at once would choke the page
      if (act === 'read') reading = reading.then(() => markRead(key, name || '')).catch(() => {}).then(() => new Promise((ok) => setTimeout(ok, 120)));
    });
    if (changed) save();
    return true;
  };

  // ---- Сортировка чатов: our own list over WhatsApp's, in the user's order. WhatsApp's list is
  // virtual and React's, so it is not reordered: ours covers it and opens chats through WhatsApp.
  // Searching (text in WhatsApp's search) or «Как в WhatsApp» shows WhatsApp's list again.
  const SORT_NAMES = { pinned: 'закреплённые', unread: 'непрочитанные', status: 'статус', labels: 'метки', done: '«Готово» в конце' };
  // in the statuses' own order, then chats without one, then «Готово»
  const statusRank = (id) => { const i = statuses().findIndex((x) => x.id === id); return id === 'done' ? STATUS_MAX + 1 : i < 0 ? STATUS_MAX : i; };
  const activeRules = () => (sortCfg && sortCfg.enabled ? (sortCfg.rules || []).filter((r) => r.on).map((r) => r.id) : []);
  // ---- the chats' pictures for our own list. WhatsApp moves them about in its data from version to version, so every
  // known place is looked at, then the picture its own row shows; for a row on screen that has none yet WhatsApp is
  // asked the way its own list asks: once for each chat, one after another
  const mod = (name) => { try { return (window.require && window.require(name)) || null; } catch (e) { return null; } };
  const picStore = () => { const a = mod('WAWebCollections'); const b = mod('WAWebProfilePicThumbCollection'); return (a && a.ProfilePicThumb) || (b && (b.ProfilePicThumbCollection || b.default)) || null; };
  const picUrl = (x) => (typeof x === 'string' && /^(https:|blob:|data:image\/)/.test(x) && !/["\\\n]/.test(x) ? x : '');
  const picFrom = (p) => {
    if (!p) return '';
    const G = mod('WAWebProfilePicThumbGetters');
    for (const get of [() => G && G.getImg && G.getImg(p), () => p.img, () => p.previewEurl, () => p.eurl, () => p.attributes && p.attributes.eurl]) {
      try { const u = picUrl(get()); if (u) return u; } catch (e) { /* not there in this version */ }
    }
    return '';
  };
  const picOf = (chat) => {
    const c = chat.contact; const P = picStore();
    for (const get of [() => P && P.get(chat.id), () => c && P && P.get(c.id), () => c && c.getProfilePicThumb && c.getProfilePicThumb(), () => c && c.profilePicThumb]) {
      try { const u = picFrom(get()); if (u) return u; } catch (e) { /* not there in this version */ }
    }
    return '';
  };
  const rowPics = new Map(); // by the name in the row
  const seeRowPics = () => rows().forEach((r) => {
    const i = Array.from(r.querySelectorAll('img')).find((x) => x.offsetWidth >= 36 && x.offsetHeight >= 36); // not an emoji
    const u = i && picUrl(i.currentSrc || i.src); const name = u && rowName(r);
    if (name) rowPics.set(name, u);
  });
  const picAsked = new Set(); let picBusy = false;
  const askPics = async () => {
    if (picBusy || !sortBox) return;
    const P = picStore(); const st = store();
    if (!P || !P.find || !st || !st.Chat.get) return;
    picBusy = true;
    try {
      for (;;) {
        const sl = sortBox && sortBox.querySelector('.hv-sl'); if (!sl) break;
        const v = sl.getBoundingClientRect();
        const next = Array.from(sl.querySelectorAll('[data-nopic]')).find((r) => { const b = r.getBoundingClientRect(); return b.bottom > v.top && b.top < v.bottom && !picAsked.has(r.dataset.hvk); });
        if (!next) break;
        picAsked.add(next.dataset.hvk);
        try { const chat = st.Chat.get(next.dataset.hvk); if (chat && picFrom(await P.find(chat.id))) draw(); } catch (e) { /* no picture, or hidden from us */ }
        await new Promise((ok) => setTimeout(ok, 250));
      }
    } finally { picBusy = false; }
  };
  const allChats = () => {
    const st = store(); const out = [];
    if (st) {
      seeRowPics();
      const act = activeId();
      for (const chat of models(st.Chat)) {
        if (!chat || !chat.id || chat.archive || chat.isNewsletter || chat.isBroadcast) continue;
        const key = String(chat.id._serialized || chat.id);
        const name = titleOf(chat);
        const lm = models(chat.msgs).filter((x) => x && x.id && !x.isNotification).pop();
        const last = lm ? (lm.type === 'chat' ? lm.body : (MEDIA[lm.type] || 'Вложение') + (lm.caption ? ': ' + lm.caption : '')) : '';
        const pic = picOf(chat) || (!twins().has(name) && rowPics.get(name)) || '';
        out.push({ key, name, unread: Math.max(0, chat.unreadCount || 0), last: norm(last), ack: lm && lm.id.fromMe ? ackOf(lm) : null, t: chat.t || 0, pin: !!chat.pin, group: !!chat.isGroup, muted: !!(chat.mute && chat.mute.expiration), pic, on: key === act, m: metaOf(key, name) });
      }
    } else {
      // the preview page: its list
      const cur = headerName();
      rows().forEach((r, i) => {
        const name = rowName(r);
        const msg = r.querySelector('.msg');
        out.push({ key: 'n:' + name, name, unread: Number((r.querySelector('.cnt') || {}).textContent) || 0, last: norm(msg && msg.textContent).replace(/^✓✓\s*/, ''), ack: msg && msg.querySelector('.tk') ? 3 : null,
          t: 2e9 - i, time: norm((r.querySelector('.tm') || {}).textContent), pin: false, group: /участник/.test(r.dataset.sub || ''), muted: false, pic: '', on: name === cur, m: metaOf('n:' + name, name) });
      });
    }
    return out;
  };
  const sortChats = (list, rules) => {
    const key = (c) => rules.map((r) => {
      const m = c.m || {};
      if (r === 'pinned') return c.pin ? 0 : 1;
      if (r === 'unread') return c.unread ? 0 : 1;
      if (r === 'status') return statusRank(m.status);
      if (r === 'labels') return m.labels && m.labels.length ? 0 : 1;
      if (r === 'done') return m.status === 'done' ? 1 : 0;
      return 0;
    });
    return list.map((c) => ({ c, k: key(c) })).sort((a, b) => {
      for (let i = 0; i < a.k.length; i++) if (a.k[i] !== b.k[i]) return a.k[i] - b.k[i];
      return b.c.t - a.c.t;
    }).map((x) => x.c);
  };
  window.__hvSortRules = (list, rules) => sortChats(list, rules); // tests
  const ago = (t) => {
    if (!t || t > 1.9e9) return '';
    const d = new Date(t * 1000); const now = new Date(); const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === y.toDateString()) return 'вчера';
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
  };
  const AV_PERSON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 212 212'%3E%3Cpath fill='%23fff' d='M106 45c22 0 38 17 38 38s-16 38-38 38-38-17-38-38 16-38 38-38zm0 90c38 0 66 17 76 43a106 106 0 0 1-152 0c10-26 38-43 76-43z'/%3E%3C/svg%3E";
  const AV_GROUP = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 212 212'%3E%3Cg fill='%23fff'%3E%3Ccircle cx='80' cy='82' r='28'/%3E%3Ccircle cx='140' cy='90' r='22'/%3E%3Cpath d='M28 160c6-26 26-40 52-40s46 14 52 40a106 106 0 0 1-104 0zM128 124c24-2 44 10 52 34a106 106 0 0 1-30 18c-2-22-10-38-22-52z'/%3E%3C/g%3E%3C/svg%3E";
  let sortBox = null; let nativeShown = false;
  const searching = () => {
    const f = document.querySelector('#side [contenteditable="true"], #side input[type="text"], aside input');
    return !!(f && norm(f.value || f.textContent));
  };
  // How far our last message got, as WhatsApp counts it: -1 and below not sent, 0 waiting, 1 sent, 2 delivered, 3 read,
  // 4 played. Not known = null: then nothing is drawn, a tick must never say more than WhatsApp knows.
  const ackOf = (msg) => {
    const G = mod('WAWebMsgGetters');
    for (const get of [() => msg.ack, () => msg.attributes && msg.attributes.ack, () => G && G.getAck && G.getAck(msg)]) {
      try { const n = get(); if (typeof n === 'number' && !Number.isNaN(n)) return n; } catch (e) { /* not there in this version */ }
    }
    return null;
  };
  const ACK = [
    ['Ожидает отправки', 'M5.5 0a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zm0 1.1a4.4 4.4 0 1 1 0 8.8 4.4 4.4 0 0 1 0-8.8zM5 2.6v3.2l2.3 1.4.5-.85L6 5.25V2.6z', 11],
    ['Отправлено', 'M11.07.65 10.4.13a.48.48 0 0 0-.67.08L4.55 6.86 2.15 4.6a.48.48 0 0 0-.68.02l-.56.6a.48.48 0 0 0 .02.68l3.17 2.96c.2.19.52.17.7-.05L11.15 1.3a.48.48 0 0 0-.08-.66z', 12],
    ['Доставлено', 'M11.07.65 10.4.13a.48.48 0 0 0-.67.08L4.55 6.86 2.15 4.6a.48.48 0 0 0-.68.02l-.56.6a.48.48 0 0 0 .02.68l3.17 2.96c.2.19.52.17.7-.05L11.15 1.3a.48.48 0 0 0-.08-.66zM15.07.65 14.4.13a.48.48 0 0 0-.67.08L7.55 6.86l-.53-.5-.95 1.12 1.27 1.18c.2.19.52.17.7-.05L15.15 1.3a.48.48 0 0 0-.08-.66z', 16],
  ];
  const ACK_BAD = ['Не отправлено', 'M5.5 0a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM4.8 2.4h1.4v4H4.8zm0 5h1.4v1.4H4.8z', 11];
  // The ticks before our message, as in WhatsApp: blue only when it is read. Built with createElementNS (the page may
  // refuse innerHTML under Trusted Types).
  const ticks = (ack, mut) => {
    const [name, d, w] = ack < 0 ? ACK_BAD : ACK[Math.min(ack, 2)];
    const said = ack >= 3 ? 'Прочитано' : name;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} 11`);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', '11');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', said); svg.dataset.ack = String(ack);
    svg.style.cssText = 'display:inline-block;vertical-align:-1px;margin-right:4px';
    const title = document.createElementNS(ns, 'title'); title.textContent = said;
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('fill', ack < 0 ? '#e53935' : ack >= 3 ? '#53bdeb' : mut);
    path.setAttribute('d', d);
    svg.append(title, path);
    return svg;
  };
  // ---- Вкладки над списком чатов, as in Hivo Space (shared/folders.js) and Hivogram: «Все», «Личные», then a tab for
  // every status some chat has; a tab shows only its chats. The chats of a
  // tab are our own list over WhatsApp's (drawSort): WhatsApp's own list stays as it is.
  const TAB_KEY = 'hv-tab-v1';
  let tab = 'all';
  try { tab = localStorage.getItem(TAB_KEY) || 'all'; } catch (e) { /* no storage */ }
  const usedStatuses = () => { const used = new Set(Object.values(meta.chats).map((r) => r.status)); return statuses().filter((s) => used.has(s.id) || tab === 's:' + s.id); };
  // the tab in effect: '' = the whole list (also when its status is no longer known)
  const tabOn = () => (tab === 'p2p' ? tab : tab.startsWith('s:') && !!statusOf(tab.slice(2)) ? tab : '');
  let tabBar = null; let tabSig = ''; let tabMoved = ''; let tabFresh = false; let counts = {}; let countsAt = 0;
  // chats with unread messages in each tab (chats without sound are not counted), once a second at most
  const countTabs = () => {
    if (Date.now() - countsAt < 1000) return counts;
    const out = {}; const add = (k) => { out[k] = (out[k] || 0) + 1; };
    const st = store();
    const one = (group, m) => { add('all'); if (!group) add('p2p'); if (m && m.status) add('s:' + m.status); };
    if (st) {
      for (const chat of models(st.Chat)) {
        if (!chat || !chat.id || !(chat.unreadCount > 0 || chat.markedUnread) || chat.archive || chat.isNewsletter || chat.isBroadcast || (chat.mute && chat.mute.expiration)) continue;
        one(!!chat.isGroup, metaOf(String(chat.id._serialized || chat.id), titleOf(chat)));
      }
    } else allChats().forEach((c) => { if (c.unread) one(c.group, c.m); });
    countsAt = Date.now(); counts = out;
    return out;
  };
  const choose = (t) => {
    if (t === tab) return;
    tab = t; tabFresh = true; countsAt = 0;
    try { localStorage.setItem(TAB_KEY, tab); } catch (e) { /* full */ }
    draw();
  };
  // The mouse wheel and pressing and pulling scroll the row; a pull is not a click on the tab under it.
  const tabScroll = (box) => {
    let id = null; let x0 = 0; let left = 0; let moved = false;
    box.addEventListener('wheel', (e) => {
      if (e.ctrlKey || box.scrollWidth <= box.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      box.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? box.clientWidth : 1);
      e.preventDefault();
    }, { passive: false });
    box.addEventListener('pointerdown', (e) => { moved = false; id = e.pointerType === 'mouse' && e.button === 0 && box.scrollWidth > box.clientWidth ? e.pointerId : null; x0 = e.clientX; });
    box.addEventListener('pointermove', (e) => {
      if (id === null || e.pointerId !== id) return;
      if (!(e.buttons & 1)) { id = null; return; }
      if (!moved) {
        if (Math.abs(e.clientX - x0) < 5) return;
        moved = true; x0 = e.clientX; left = box.scrollLeft;
        try { box.setPointerCapture(id); } catch (err) { /* the pointer is gone */ }
      }
      box.scrollLeft = left - (e.clientX - x0);
    });
    const end = () => { id = null; if (moved) setTimeout(() => { moved = false; }, 0); }; // after the click that ends the pull
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    box.addEventListener('click', (e) => { if (moved) { moved = false; e.stopPropagation(); e.preventDefault(); } }, true);
  };
  // A list of our own drawn again: the rows that did not change stay as they are, those that moved slide to their new
  // place, a new one fades in. The list keeps its scroll and what the mouse is on.
  const keepRows = (box, list, make, sigOf) => {
    const had = box.hvRows || new Map(); const soft = had.size > 0 && !tabFresh && !calm() && Date.now() - scrolledAt > 200;
    const top = box.scrollTop; const h = box.clientHeight; const was = new Map(); const now = new Map();
    const y = (n) => n.offsetTop - (n.offsetParent === box ? 0 : box.offsetTop);
    if (soft) had.forEach((v, k) => was.set(k, y(v.node)));
    list.forEach((c) => { const sig = sigOf(c); const old = had.get(c.key); now.set(c.key, old && old.sig === sig ? old : { node: make(c), sig }); });
    const keep = new Set(Array.from(now.values(), (v) => v.node));
    Array.from(box.children).forEach((n) => { if (!keep.has(n)) n.remove(); });
    let at = box.firstElementChild;
    now.forEach((v) => { if (v.node === at) at = at.nextElementSibling; else box.insertBefore(v.node, at); });
    box.hvRows = now; if (box.scrollTop !== top) box.scrollTop = top;
    if (!soft) return;
    const seen = (v) => v !== undefined && v > top - 90 && v < top + h;
    const moves = Array.from(now, ([k, v]) => [v.node, was.get(k), y(v.node)]).filter(([, a, b]) => a !== b && (seen(a) || seen(b)));
    moves.forEach(([n, a, b]) => {
      if (!n.animate) return;
      if (a === undefined) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE });
      else n.animate([{ transform: `translateY(${Math.max(-h, Math.min(h, a - b))}px)` }, { transform: 'none' }], { duration: 280, easing: EASE });
    });
  };
  // labels, the reminder and the note stand on the line of the last message, the same in every list
  const lineChips = (tiny, m, p) => {
    const box = el('div', 'flex:0 1 auto;min-width:0;max-width:62%;display:flex;align-items:center;justify-content:flex-end;gap:4px;overflow:hidden');
    const ls = m.labels || [];
    ls.slice(0, 1).forEach((n) => box.append(tiny(n, labelColor(n))));
    if (ls.length > 1) { const more = tiny('+' + (ls.length - 1), p.mut); more.title = ls.slice(1).join(', '); box.append(more); }
    if (m.remind) box.append(tiny(remindShort(m.remind.at), m.remind.at <= Date.now() ? '#e53935' : '#1e88e5', m.remind.at <= Date.now(), 'bell'));
    if (m.note) box.append(noteChip(tiny, m.note, p.mut, 220));
    return box.children.length ? box : '';
  };
  // our list goes away: the messenger's own is seen under it at once
  const leave = (box) => {
    if (!box.isConnected || calm() || !box.animate) { box.remove(); return; }
    box.style.pointerEvents = 'none';
    const a = box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out' }); a.onfinish = a.oncancel = () => box.remove();
  };
  // the list of a tab just chosen comes in softly
  const fadeIn = (box) => {
    if (!tabFresh) return;
    tabFresh = false;
    if (box && box.animate && !calm()) box.animate([{ opacity: 0.25, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE });
  };
  // the row stands right above WhatsApp's list, under its search and its own filters
  const tabPlace = () => { const side = document.querySelector('#pane-side') || document.querySelector('#list'); return side && { before: side, width: side.getBoundingClientRect().width }; };
  const moveMark = (anim) => {
    const on = tabBar.querySelector('[aria-selected=true]'); const mark = tabBar.lastElementChild;
    if (!on || !on.offsetWidth) return;
    if (tabMoved !== tab) { tabMoved = tab; if (tabBar.scrollWidth > tabBar.clientWidth) on.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: anim && !calm() ? 'smooth' : 'auto' }); }
    mark.style.transition = anim && !calm() ? `transform .3s ${EASE}, width .3s ${EASE}` : 'none';
    mark.style.width = Math.max(0, on.offsetWidth - 20) + 'px';
    mark.style.transform = `translateX(${on.offsetLeft + 10}px)`;
  };
  const drawTabs = (at) => {
    const st = usedStatuses();
    if (!at || at.width < 200 || searching()) { if (tabBar) { tabBar.remove(); tabBar = null; tabSig = ''; } return; }
    const p = pal(); const accent = dark() ? '#00a884' : '#008069'; const now = tabOn() || 'all'; const n = countTabs();
    const list = [['all', 'Все'], ['p2p', 'Личные']].concat(st.map((s) => ['s:' + s.id, s.name, s.color]));
    const shape = JSON.stringify([list, dark()]);
    const fresh = !tabBar || tabBar.dataset.shape !== shape;
    if (!tabBar) { tabBar = el('div'); tabBar.id = 'hv-tabs'; tabBar.setAttribute('role', 'tablist'); tabBar.setAttribute('aria-label', 'Статусы чатов'); tabScroll(tabBar); }
    const moved = tabBar.nextElementSibling !== at.before || !tabBar.isConnected;
    if (moved) at.before.before(tabBar);
    if (fresh) {
      tabBar.dataset.shape = shape;
      tabBar.setAttribute('style', `position:relative;flex:none;display:flex;gap:2px;box-sizing:border-box;width:100%;min-width:0;height:41px;padding:0 10px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;border-bottom:1px solid ${p.line};background:${p.bg};font:600 14px/20px Nunito,system-ui,-apple-system,"Segoe UI",sans-serif`);
      tabBar.textContent = '';
      list.forEach(([id, text, color]) => {
        const b = el('button', 'all:unset;box-sizing:border-box;flex:none;display:flex;align-items:center;gap:6px;height:40px;padding:0 10px;border-radius:10px 10px 0 0;white-space:nowrap;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;transition:color .15s,background-color .15s');
        b.dataset.tab = id; b.setAttribute('role', 'tab');
        if (color) { b.append(el('span', `flex:none;width:8px;height:8px;border-radius:50%;transform:translateY(-.6px);background:${color}`)); b.title = `Чаты со статусом «${text}»`; }
        b.append(el('span', '', text), el('span'));
        b.onmouseenter = () => { b.style.background = p.hov; }; b.onmouseleave = () => { b.style.background = ''; };
        b.onfocus = () => { if (b.matches(':focus-visible')) b.style.boxShadow = `inset 0 0 0 2px ${accent}`; }; b.onblur = () => { b.style.boxShadow = ''; };
        b.addEventListener('click', () => choose(id));
        tabBar.append(b);
      });
      tabBar.onkeydown = (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const all = Array.from(tabBar.querySelectorAll('[role=tab]')); const i = all.findIndex((b) => b.dataset.tab === (tabOn() || 'all'));
        const next = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
        e.preventDefault(); e.stopPropagation(); choose(next.dataset.tab); next.focus();
      };
      tabBar.append(el('i', `position:absolute;left:0;bottom:0;width:0;height:3px;border-radius:3px 3px 0 0;background:${accent}`));
    }
    const sig = JSON.stringify([now, n, Math.round(at.width)]);
    if (sig === tabSig && !fresh && !moved) return;
    tabSig = sig;
    tabBar.querySelectorAll('[role=tab]').forEach((b) => {
      const on = b.dataset.tab === now; const k = n[b.dataset.tab] || 0; const c = b.lastElementChild;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      b.style.color = on ? accent : p.mut;
      c.textContent = k ? (k > 99 ? '99+' : String(k)) : '';
      c.setAttribute('style', k ? `box-sizing:border-box;min-width:20px;height:20px;padding:0 6px;border-radius:10px;font-size:12px;font-weight:700;text-align:center;font-variant-numeric:tabular-nums;background:${on ? accent : p.mut};color:${dark() ? '#111b21' : '#fff'}` : 'display:none');
    });
    moveMark(!fresh && !moved);
  };

  const drawSort = () => {
    const side = document.querySelector('#pane-side') || document.querySelector('#list');
    const only = tabOn();
    const rules = nativeShown ? [] : activeRules();
    const want = side && (rules.length || only) && !searching();
    if (!want) { if (sortBox) { leave(sortBox); sortBox = null; } return false; }
    const p = pal(); const rc = side.getBoundingClientRect();
    // the list column is hidden (iPhone: a chat is open) — drop the old list, or it stays over the chat
    if (!rc.width || !rc.height) { if (sortBox) { sortBox.remove(); sortBox = null; } return false; }
    const o = overList(side, side);
    const mine = only ? allChats().filter((c) => (only === 'p2p' ? !c.group : !!c.m && c.m.status === only.slice(2))) : allChats();
    const list = sortChats(mine, rules).slice(0, 300);
    const sig = JSON.stringify([Math.round(rc.left), Math.round(rc.top), Math.round(o.x), Math.round(o.y), Math.round(rc.width), Math.round(rc.height), dark(), rules, only, list.map((c) => [c.key, c.unread, c.last, c.ack, c.t, c.on, c.m, c.pic]), meta.labels, meta.statusesAt]);
    if (sortBox && sortBox.dataset.sig === sig && sortBox.isConnected) { askPics(); return true; }
    if (!sortBox) { sortBox = el('div'); sortBox.id = 'hv-sort'; }
    if (sortBox.parentElement !== host) host.append(sortBox);
    sortBox.dataset.sig = sig;
    sortBox.setAttribute('style', `position:absolute;left:${rc.left - o.x}px;top:${rc.top - o.y}px;width:${rc.width}px;height:${rc.height}px;display:flex;flex-direction:column;background:${p.bg};color:${p.fg};font:14px/1.35 Nunito,system-ui,-apple-system,"Segoe UI",sans-serif`);
    if (sortBox.firstElementChild && sortBox.firstElementChild !== sortBox.querySelector('.hv-sl')) sortBox.firstElementChild.remove();
    const bar = el('div', `flex:none;display:flex;align-items:center;gap:8px;padding:6px 20px 8px;font-size:12px;color:${p.mut}`);
    bar.append(el('span', 'flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', 'Сортировка: ' + rules.map((r) => SORT_NAMES[r]).join(', ')));
    bar.prepend(icon('sort', 15));
    const nat = el('button', `flex:none;border:0;background:none;font:inherit;font-weight:600;color:${dark() ? '#00a884' : '#008069'};cursor:pointer;padding:2px 4px`, 'Как в WhatsApp');
    nat.title = 'Показать список WhatsApp как есть (до перезагрузки страницы). Отключить совсем: Настройки Hivo WA → Сортировка чатов';
    nat.addEventListener('click', () => { nativeShown = true; draw(); });
    bar.append(nat);
    let sl = sortBox.querySelector('.hv-sl');
    if (!sl || tabFresh) { if (sl) sl.remove(); sl = el('div'); sl.className = 'hv-sl'; }
    sl.setAttribute('style', `flex:1;overflow-y:auto;overflow-anchor:none;padding:${rules.length ? 0 : 6}px 8px 0`);
    if (sl.parentElement !== sortBox) sortBox.append(sl);
    keepRows(sl, list, (c) => {
      const m = c.m || {};
      const row = el('div', `display:flex;align-items:center;gap:13px;height:72px;padding:0 12px;border-radius:10px;cursor:pointer;${c.on ? `background:${p.hov2 || (dark() ? '#2a3942' : '#f0f2f5')}` : ''}`);
      row.onmouseenter = () => { if (!c.on) row.style.background = dark() ? '#202c33' : '#f5f6f6'; };
      row.onmouseleave = () => { if (!c.on) row.style.background = ''; };
      row.dataset.hvk = c.key; row.dataset.hvn = c.name; if (!c.pic) row.dataset.nopic = '';
      row.addEventListener('click', () => { window.__hvOpenChat(c.key); });
      const av = el('div', `flex:none;width:49px;height:49px;border-radius:50%;background:${dark() ? '#6a7175' : '#dfe5e7'}`);
      // under a picture that does not load the drawn person is seen
      av.style.backgroundImage = (c.pic ? `url("${c.pic}"), ` : '') + `url("${c.group ? AV_GROUP : AV_PERSON}")`;
      av.style.backgroundPosition = 'center'; av.style.backgroundSize = 'cover'; av.style.backgroundRepeat = 'no-repeat';
      const mid = el('div', `flex:1;min-width:0;align-self:stretch;display:flex;flex-direction:column;justify-content:center;gap:2px;border-bottom:1px solid ${c.on ? 'transparent' : p.line}`);
      const top = el('div', 'display:flex;align-items:center;gap:8px');
      const st = statusOf(m.status); const tiny = tinyOn(p.bg);
      top.append(el('span', 'flex:0 1 auto;min-width:0;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', c.name));
      if (st) { const chip = tiny(st.name, st.color, true); top.append(chip); if (changed('own ', c.key, m.status)) popIn(chip); } else changed('own ', c.key, '');
      top.append(el('span', `flex:none;margin-left:auto;font-size:12px;color:${c.unread ? (dark() ? '#00a884' : '#1fa855') : p.mut}`, c.time || ago(c.t)));
      const bot = el('div', 'display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden');
      const pv = el('span', `flex:1;min-width:0;font-size:14px;color:${p.mut};white-space:nowrap;overflow:hidden;text-overflow:ellipsis`);
      if (c.ack !== null) pv.append(ticks(c.ack, p.mut));
      pv.append(document.createTextNode(c.last || ''));
      bot.append(pv);
      bot.append(lineChips(tiny, m, p));

      if (c.pin) { const pn = el('span', `flex:none;display:flex;color:${p.mut}`); pn.title = 'Закреплён'; pn.append(icon('pin', 15)); bot.append(pn); }
      if (c.unread) bot.append(el('span', `flex:none;min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:${dark() ? '#00a884' : '#008069'};color:${dark() ? '#111b21' : '#fff'};font-weight:600;font-size:12px;line-height:20px;text-align:center`, String(c.unread)));
      mid.append(top, bot);
      row.append(av, mid);
      return row;
    }, (c) => JSON.stringify([c, c.t && ago(c.t), c.m && c.m.remind && c.m.remind.at <= Date.now(), dark(), meta.labels, meta.statusesAt]));
    if (!list.length) sl.append(el('div', `padding:48px 24px;text-align:center;color:${p.mut}`, only === 'p2p' ? 'Личных чатов нет' : 'Чатов с этим статусом нет'));
    if (rules.length) sortBox.prepend(bar);
    fadeIn(sl); askPics();
    return true;
  };

  const listSide = () => document.querySelector('#pane-side') || document.querySelector('#list');
  // the chat of a list row: a row has only a name, WhatsApp's own data say whose it is; no key = several people
  const rowChat = (t) => {
    const r = rows().find((x) => x.contains(t)); const name = r && rowName(r);
    if (!name) return null;
    const st = store();
    if (!st) return { key: twins().has(name) ? '' : 'n:' + name, name };
    const same = models(st.Chat).filter((x) => x && x.id && !x.isNewsletter && !x.isBroadcast && titleOf(x) === name);
    return same.length ? { key: same.length === 1 ? String(same[0].id._serialized || same[0].id) : '', name } : null; // none: not a chat («Архив», a found contact)
  };

  // ---- a right click (a long press on a phone) on a chat in the list: its status, labels, reminder and note
  // without opening it. The messenger's own menu opens as always, ours stands next to it.
  let spot = null; // the menus of the row open at this point
  const spotAt = (x, y) => {
    if (!spot || !spot.isConnected) { spot = el('div', 'position:fixed;width:0;height:0;pointer-events:none'); spot.id = 'hv-lb-spot'; document.body.append(spot); }
    spot.style.left = x + 'px'; spot.style.top = y + 'px';
    return spot;
  };
  // the messenger's menu is known by its place: what came over the list at the cursor
  const nativeMenu = (x, y, side) => {
    for (const [dx, dy] of [[12, 12], [-12, 12], [12, -12], [-12, -12]]) {
      let e = document.elementFromPoint(x + dx, y + dy);
      if (side && x + dx > side.getBoundingClientRect().right) continue; // past the list: the open chat, not a menu
      if (!e || (pop && pop.contains(e)) || (side && (side.contains(e) || e.contains(side)))) continue;
      let r = null;
      for (; e && e !== document.body; e = e.parentElement) {
        const q = e.getBoundingClientRect();
        if (q.width > 420 || q.height > innerHeight * 0.95) break;
        if (q.width >= 100 && q.height >= 60) r = q;
      }
      if (r) return r;
    }
    return null;
  };
  const rowMenu = (c, x, y, side) => {
    const a = spotAt(x, y); const small = innerWidth < 600;
    closePop();
    // the messenger's menu goes when one of ours is chosen: it closes by a press outside of it
    const then = (f) => () => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window })); f(); };
    popup(a, (box, p) => {
      box.dataset.row = '1'; box.style.maxHeight = 'calc(100vh - 16px)'; box.style.overflowY = 'auto';
      box.append(el('div', `padding:4px 10px 6px;font-size:12px;color:${p.mut};white-space:nowrap;overflow:hidden;text-overflow:ellipsis`, c.name));
      if (!c.key) { box.append(el('div', 'padding:2px 10px 8px', 'Есть несколько чатов с таким именем. Откройте нужный и поставьте статус под именем.')); return; }
      const r = rec(c); const st = statusOf(r.status);
      if (small) box.append(item(p, st ? 'Статус: ' + st.name : 'Статус', st ? st.color : '', null, then(() => statusMenu(a, c))));
      else statusItems(box, p, a, c, then);
      const line = el('div', `height:1px;margin:5px 10px;background:${p.line}`);
      if (!small) box.append(line);
      box.append(item(p, r.labels.length ? 'Метки: ' + r.labels.join(', ').slice(0, 40) : 'Метки', '', null, then(() => labelMenu(a, c))));
      box.append(item(p, r.remind ? 'Напоминание: ' + whenText(r.remind.at) : 'Напомнить', '', null, then(() => remindEdit(a, c))));
      box.append(item(p, r.note ? 'Изменить заметку' : 'Заметка', '', null, then(() => noteEdit(a, c))));
    }, 'Чат в списке');
    const box = pop;
    const put2 = (n) => {
      const w = box.offsetWidth; const h = box.offsetHeight; const s = side && side.getBoundingClientRect();
      let left = x; let top = y;
      if (small) {
        left = 8;
        if (n) top = n.top - h - 6 >= 8 ? n.top - h - 6 : n.bottom + 6 + h <= innerHeight - 8 ? n.bottom + 6 : 8;
      } else if (n) {
        left = n.right + 6 + w <= innerWidth - 8 ? n.right + 6 : n.left - 6 - w; top = n.top;
      } else if (s && !c.own) left = s.right + 6;
      box.style.left = Math.max(8, Math.min(left, innerWidth - w - 8)) + 'px';
      box.style.top = Math.max(8, Math.min(top, innerHeight - h - 8)) + 'px';
      spotAt(parseFloat(box.style.left), parseFloat(box.style.top) - 6);
    };
    put2(null);
    // it opens a moment later, some of them with an animation
    if (!c.own) [40, 120, 260].forEach((ms) => setTimeout(() => { if (pop !== box) return; const n = nativeMenu(x, y, side); if (n) put2(n); }, ms));
  };
  document.addEventListener('contextmenu', (e) => {
    if (window.__hvReadMenu || !e.target.closest || (pop && pop.contains(e.target))) return; // our own «Прочитано» opens that menu too
    const mine = e.target.closest('[data-hvk]');
    const c = mine ? { key: mine.dataset.hvk, name: mine.dataset.hvn, own: true } : rowChat(e.target);
    if (!c) { closePop(); return; }
    if (c.key) c.key = markKey(c.key, c.name);
    if (mine) e.preventDefault();
    let x = e.clientX; let y = e.clientY;
    if (!x && !y) { const b = e.target.getBoundingClientRect(); x = b.left + 40; y = b.top + b.height / 2; } // the keyboard's menu key
    rowMenu(c, x, y, mine ? mine.parentElement : listSide());
  }, true);

  // each on its own: what one cannot find on a changed page must not take the others away
  const part = (f) => { try { f(); } catch (e) { /* the page is changing */ } };
  let queued = false;
  const draw = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; part(drawStrip); part(() => drawTabs(tabPlace())); part(() => { let own = false; try { own = drawSort(); } catch (e) { if (sortBox) { sortBox.remove(); sortBox = null; } } ownOn = own; if (own) clearList(); else drawList(); }); }); };
  // the page changes many times a second while messages load: our marks follow eight times a second at most
  let soonTimer = 0;
  // while the list scrolls the page gives its rows to other chats: then the marks follow at every frame
  let scrolledAt = 0;
  const soon = () => { if (Date.now() - scrolledAt < 300) { draw(); return; } if (!soonTimer) soonTimer = setTimeout(() => { soonTimer = 0; draw(); }, 120); };
  // the document itself: this script runs before the page has its <html>, documentElement is null then
  // another chat was opened: its own status stands under its name at once, not the one of the chat before
  let seenHead = '';
  const headNow = () => { const h = document.querySelector('#main header'); return h ? h.textContent : ''; };
  const seeing = () => { const h = headNow(); if (h !== seenHead) { seenHead = h; draw(); } soon(); };
  new MutationObserver(seeing).observe(document, { childList: true, subtree: true, characterData: true });
  addEventListener('resize', draw); document.addEventListener('scroll', () => { scrolledAt = Date.now(); draw(); }, true);
  // the row under the mouse changes its colour: so does what stands behind its marks
  let hovered = null;
  document.addEventListener('pointerover', (e) => { const row = watched && watched.contains(e.target) ? Array.from(marked.keys()).find((x) => x.contains(e.target)) || null : null; if (row === hovered) return; hovered = row; movedAt = Date.now(); follow(); }, { passive: true });
  document.addEventListener('transitionend', soon, true); // rows slide to a new place
  addEventListener('storage', (e) => { if (e.key === KEY) { meta = load(); draw(); } });
  setInterval(draw, 1500);
  setInterval(() => { if (addTels()) save(); }, 10000);
  draw();
})();
