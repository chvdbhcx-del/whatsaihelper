// Скопировано из hivowa/src/labels.js (HEAD, a1cf57d) скриптом hivowa-ios/tools/sync-shared.sh. Не править здесь.
// Метки, статусы и заметки in a WhatsApp page (ported from Hivogram's chat folders/notes).
// A strip under the open chat's header: the dialog's status (Новый / В работе / Ждёт клиента /
// Готово), its labels and a private note. The chat list shows the status and labels next to each
// chat. Everything stays in this account's own page storage: WhatsApp and the client never see it.
// Injected into every account page at start (main.rs). The WhatsApp page is React's, so nothing
// here edits its nodes: the strip and the chips are our own elements, redrawn when the page changes.
(() => {
  if (window.__hvLbOn) return;
  window.__hvLbOn = true;
  const KEY = 'hv-meta-v1';
  const STATUSES = [
    { id: 'new', name: 'Новый', color: '#1e88e5' },
    { id: 'work', name: 'В работе', color: '#f57c00' },
    { id: 'wait', name: 'Ждёт клиента', color: '#8e24aa' },
    { id: 'done', name: 'Готово', color: '#00a884' },
  ];
  const COLORS = ['#e53935', '#f57c00', '#fbc02d', '#00a884', '#1e88e5', '#8e24aa', '#6d4c41', '#546e7a'];
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const load = () => { try { const m = JSON.parse(localStorage.getItem(KEY)); if (m && m.chats) return m; } catch (e) { /* new */ } return { chats: {}, labels: [] }; };
  // Hivo WA keeps a copy (for the backup file and a fresh profile), given here at start
  const kept = null;
  const hadOwn = !!localStorage.getItem(KEY);
  let meta = hadOwn || !kept || !kept.chats ? load() : { chats: kept.chats, labels: kept.labels || [] };
  // after every change the copy goes to Hivo WA through the title (main.rs puts nothing on screen)
  let reportTimer = 0;
  const report = () => {
    clearTimeout(reportTimer);
    reportTimer = setTimeout(() => {
      const t = document.title;
      if (t.startsWith('\u2063')) { report(); return; }
      document.title = '\u2063HVM:' + JSON.stringify(meta);
      setTimeout(() => { if (document.title.startsWith('\u2063HVM:')) document.title = t; }, 30);
    }, 1200);
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch (e) { /* full */ } report(); draw(); };
  if (!hadOwn && kept && kept.chats) { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch (e) { /* full */ } }
  else if (Object.keys(meta.chats).length && JSON.stringify(kept) !== JSON.stringify(meta)) report();
  // «Восстановить из файла»: the file's labels and notes replace these
  window.__hvMetaRestore = (m) => { if (m && m.chats) { meta = { chats: m.chats, labels: m.labels || [] }; save(); } };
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
  const current = () => {
    const name = headerName();
    if (!name) return null;
    const id = activeId();
    let key = id || 'n:' + name;
    // a chat first marked by name keeps its data once its id is known
    if (id && !meta.chats[id] && meta.chats['n:' + name]) { meta.chats[id] = meta.chats['n:' + name]; delete meta.chats['n:' + name]; }
    if (!id) { const byName = Object.keys(meta.chats).find((k) => meta.chats[k].name === name); if (byName) key = byName; }
    return { key, name };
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
  const chip = (text, color, solid) => el('span', `display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 9px;border-radius:11px;font-size:12px;font-weight:500;white-space:nowrap;cursor:pointer;${solid ? `background:${color};color:#fff` : `background:${color}22;color:${color}`}`, text);
  let pop = null;
  const closePop = () => { if (pop) pop.remove(); pop = null; };
  const popup = (anchor, build) => {
    closePop();
    const p = pal();
    pop = el('div', `position:fixed;z-index:2147483000;min-width:220px;max-width:340px;padding:6px;border-radius:12px;background:${p.pop};color:${p.fg};box-shadow:0 8px 28px rgba(11,20,26,.26);font:14px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif`);
    pop.addEventListener('mousedown', (e) => e.stopPropagation());
    build(pop, p);
    document.body.append(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = (r.bottom + 6) + 'px';
  };
  document.addEventListener('mousedown', closePop, true);
  // Ctrl+K: Hivo WA's account finder (main.rs reads the title, then the title is put back)
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.code !== 'KeyK' || !e.isTrusted) return;
    e.preventDefault(); e.stopPropagation();
    const t = document.title;
    if (t.startsWith('\u2063')) return;
    document.title = '\u2063HVK:' + Date.now();
    setTimeout(() => { if (document.title.startsWith('\u2063HVK:')) document.title = t; }, 30);
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); }, true);
  const item = (p, text, dot, on, click) => {
    const r = el('div', 'display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:8px;cursor:pointer');
    if (dot) r.append(el('span', `width:10px;height:10px;border-radius:50%;flex:none;background:${dot}`));
    r.append(el('span', 'flex:1', text));
    if (on) r.append(el('span', `color:#00a884;font-weight:600`, '✓'));
    r.onmouseenter = () => { r.style.background = p.hov; }; r.onmouseleave = () => { r.style.background = ''; };
    r.addEventListener('mousedown', (e) => { e.preventDefault(); click(); });
    return r;
  };

  // ---- the strip under the header
  const statusMenu = (a, c) => popup(a, (box, p) => {
    const r = rec(c);
    STATUSES.forEach((s) => box.append(item(p, s.name, s.color, r.status === s.id, () => { r.status = r.status === s.id ? '' : s.id; put(c, r); closePop(); })));
    if (r.status) box.append(item(p, 'Убрать статус', '', false, () => { r.status = ''; put(c, r); closePop(); }));
  });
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
    const b = el('button', 'border:0;border-radius:8px;padding:0 12px;background:#00a884;color:#fff;font:inherit;font-weight:500;cursor:pointer', 'Добавить');
    b.addEventListener('mousedown', (e) => { e.preventDefault(); add(); });
    row.append(inp, b); box.append(row);
    setTimeout(() => inp.focus(), 0);
  });
  const noteEdit = (a, c) => popup(a, (box, p) => {
    const r = rec(c);
    box.style.width = '320px';
    box.append(el('div', `padding:4px 6px 6px;font-size:12px;color:${p.mut}`, 'Заметка видна только вам'));
    const t = el('textarea', `display:block;width:100%;box-sizing:border-box;min-height:90px;resize:vertical;border:1px solid ${p.line};border-radius:8px;padding:8px;background:transparent;color:${p.fg};font:inherit;outline:0`);
    t.value = r.note || ''; t.maxLength = 1000;
    const row = el('div', 'display:flex;justify-content:flex-end;gap:6px;padding-top:6px');
    const ok = el('button', 'border:0;border-radius:8px;padding:7px 14px;background:#00a884;color:#fff;font:inherit;font-weight:500;cursor:pointer', 'Сохранить');
    ok.addEventListener('mousedown', (e) => { e.preventDefault(); r.note = t.value.trim(); put(c, r); closePop(); });
    t.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ok.dispatchEvent(new MouseEvent('mousedown')); });
    row.append(ok); box.append(t, row);
    setTimeout(() => t.focus(), 0);
  });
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
    const n = tiny('📝 ' + noteLine(note), color);
    Object.assign(n.style, { flex: '0 1 auto', minWidth: '34px', maxWidth: max + 'px', overflow: 'hidden', textOverflow: 'ellipsis', fontStyle: 'italic' });
    n.title = note;
    return n;
  };
  const remindEdit = (a, c) => popup(a, (box, p) => {
    const r = rec(c);
    box.style.width = '300px';
    box.append(el('div', `padding:4px 6px 6px;font-size:12px;color:${p.mut}`, 'Напомнить об этом чате'));
    const set = (at) => { r.remind = { at, text: norm(t.value).slice(0, 300) }; put(c, r); closePop(); };
    const at = (h, m, addDays) => { const d = new Date(); d.setDate(d.getDate() + addDays); d.setHours(h, m, 0, 0); return d.getTime(); };
    [['Через 1 час', () => Date.now() + 36e5], ['Через 3 часа', () => Date.now() + 3 * 36e5], ['Завтра в 10:00', () => at(10, 0, 1)], ['Через неделю', () => at(10, 0, 7)]]
      .forEach(([n, f]) => box.append(item(p, n, '', false, () => set(f()))));
    const row = el('div', 'display:flex;gap:6px;padding:6px 4px 2px');
    const dt = el('input', `flex:1;min-width:0;height:30px;border:1px solid ${p.line};border-radius:8px;padding:0 6px;background:transparent;color:${p.fg};font:inherit;outline:0`);
    dt.type = 'datetime-local';
    const base = new Date(r.remind ? r.remind.at : Date.now() + 36e5);
    dt.value = `${base.getFullYear()}-${two(base.getMonth() + 1)}-${two(base.getDate())}T${two(base.getHours())}:${two(base.getMinutes())}`;
    const ok = el('button', 'border:0;border-radius:8px;padding:0 12px;background:#00a884;color:#fff;font:inherit;font-weight:500;cursor:pointer', 'OK');
    ok.addEventListener('mousedown', (e) => { e.preventDefault(); const v = new Date(dt.value).getTime(); if (v > Date.now()) set(v); });
    row.append(dt, ok);
    const t = el('input', `display:block;width:100%;box-sizing:border-box;height:30px;margin-top:6px;border:1px solid ${p.line};border-radius:8px;padding:0 9px;background:transparent;color:${p.fg};font:inherit;outline:0`);
    t.placeholder = 'О чём напомнить (необязательно)'; t.maxLength = 300; t.value = (r.remind && r.remind.text) || '';
    [dt, t].forEach((x) => x.addEventListener('keydown', (e) => e.stopPropagation()));
    box.append(row, t);
    if (r.remind) box.append(item(p, 'Убрать напоминание', '', false, () => { delete r.remind; put(c, r); closePop(); }));
  });
  const btn = (p, text) => {
    const b = el('button', `border:0;background:none;font:inherit;font-size:13px;font-weight:500;color:${p.mut};padding:4px 8px;border-radius:12px;cursor:pointer;white-space:nowrap`, text);
    b.onmouseenter = () => { b.style.background = p.hov; }; b.onmouseleave = () => { b.style.background = ''; };
    return b;
  };
  const drawStrip = () => {
    const main = document.querySelector('#main');
    const head = main && main.querySelector('header');
    let bar = document.getElementById('hv-lb');
    const c = head && current();
    if (!c) { if (bar) bar.remove(); return; }
    const p = pal(); const r = rec(c);
    const sig = JSON.stringify([c.key, r, meta.labels, dark()]);
    if (bar && bar.dataset.sig === sig && bar.previousElementSibling === head) return;
    if (!bar) { bar = el('div'); bar.id = 'hv-lb'; }
    if (bar.previousElementSibling !== head) head.after(bar);
    bar.dataset.sig = sig;
    bar.setAttribute('style', `flex:none;display:flex;flex-direction:column;gap:6px;padding:6px 16px;background:${p.bar};border-bottom:1px solid ${p.line};font:13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;color:${p.fg};position:relative;z-index:2`);
    bar.textContent = '';
    const row = el('div', 'display:flex;align-items:center;gap:6px;flex-wrap:wrap');
    const st = STATUSES.find((s) => s.id === r.status);
    const sb = st ? chip(st.name + ' ▾', st.color, true) : btn(p, 'Статус ▾');
    sb.title = 'Статус диалога';
    sb.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); statusMenu(sb, c); });
    row.append(sb);
    r.labels.forEach((n) => { const ch = chip('# ' + n, labelColor(n)); ch.title = 'Изменить метки'; ch.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); labelMenu(ch, c); }); row.append(ch); });
    const lb = btn(p, '+ Метка');
    lb.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); labelMenu(lb, c); });
    row.append(lb);
    if (r.remind) {
      const late = r.remind.at <= Date.now();
      const rc = chip('⏰ ' + whenText(r.remind.at) + (r.remind.text ? ' · ' + r.remind.text.slice(0, 40) : ''), late ? '#e53935' : '#1e88e5', late);
      rc.title = 'Изменить напоминание';
      rc.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); remindEdit(rc, c); });
      row.append(rc);
    } else { const rb = btn(p, '+ Напомнить'); rb.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); remindEdit(rb, c); }); row.append(rb); }
    if (!r.note) { const nb = btn(p, '+ Заметка'); nb.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); noteEdit(nb, c); }); row.append(nb); }
    bar.append(row);
    if (r.note) {
      const n = el('div', `display:flex;gap:8px;align-items:flex-start;padding:6px 10px;border-radius:8px;background:${p.note};color:${p.noteFg};cursor:pointer;white-space:pre-wrap;max-height:66px;overflow:hidden`);
      n.append(el('span', 'flex:none', '📝'), el('span', 'flex:1;min-width:0', r.note));
      n.title = 'Изменить заметку';
      n.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); noteEdit(n, c); });
      bar.append(n);
    }
  };

  // ---- chips in the chat list: our own layer over each row, never inside WhatsApp's nodes
  const rows = () => Array.from(document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"], #list .chat'));
  const rowName = (r) => { const s = r.querySelector('span[title]'); return norm(s ? s.getAttribute('title') : (r.querySelector('.nm') || {}).textContent); };
  const byName = () => { const m = {}; Object.values(meta.chats).forEach((r) => { if (r.name) m[r.name] = r; }); return m; };
  const rowBg = (row) => {
    // the row itself (a selected or hovered chat), else what is behind it; never its avatar
    for (let e = row, i = 0; e && i < 2; e = e.firstElementChild && !e.firstElementChild.querySelector('img, [style*="background-image"]') && e.firstElementChild.offsetWidth > row.offsetWidth * 0.9 ? e.firstElementChild : null, i++) {
      const c = getComputedStyle(e).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    for (let e = row.parentElement; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return pal().bg;
  };
  const hasBadge = (row) => !!row.querySelector('[aria-label*="непрочитан" i], [aria-label*="unread" i], .cnt');
  let layer = null;
  const drawList = () => {
    const names = byName();
    if (!layer) { layer = el('div', 'position:fixed;inset:0;pointer-events:none;z-index:50'); layer.id = 'hv-lb-list'; document.body.append(layer); }
    const side = document.querySelector('#pane-side') || document.querySelector('#list');
    const clip = side ? side.getBoundingClientRect() : null;
    const want = [];
    rows().forEach((row) => {
      const r = names[rowName(row)];
      if (!r || (!r.status && !r.labels.length && !r.note && !r.remind)) return;
      const b = row.getBoundingClientRect();
      if (!clip || b.bottom < clip.top || b.top > clip.bottom || !b.height) return;
      want.push({ r, b, row });
    });
    const sig = JSON.stringify(want.map((w) => [w.r.status, w.r.labels, w.r.note, w.r.remind && w.r.remind.at, Math.round(w.b.left), Math.round(w.b.top), Math.round(w.b.width), rowBg(w.row), hasBadge(w.row)]).concat(meta.labels.length));
    if (layer.dataset.sig === sig) return;
    layer.dataset.sig = sig; layer.textContent = '';
    want.forEach(({ r, b, row }) => {
      // on the preview line, left of the unread counter, over the end of the preview text (with the row's own background)
      const bg = rowBg(row);
      const box = el('div', `position:absolute;display:flex;gap:4px;justify-content:flex-end;max-width:${Math.round(b.width * 0.55)}px;overflow:hidden;padding-left:18px;background:linear-gradient(90deg, transparent, ${bg} 16px);right:${Math.round(innerWidth - b.right + (hasBadge(row) ? 44 : 14))}px;top:${Math.round(b.top + b.height / 2 + 2)}px`);
      const st = STATUSES.find((s) => s.id === r.status);
      const tiny = (t, c, solid) => el('span', `height:17px;line-height:17px;padding:0 7px;border-radius:9px;font:600 11px system-ui,-apple-system,"Segoe UI",sans-serif;white-space:nowrap;${solid ? `background:${c};color:#fff` : `background:color-mix(in srgb, ${c} 16%, ${bg});color:${c}`}`, t);
      if (st) box.append(tiny(st.name, st.color, true));
      r.labels.slice(0, 3).forEach((n) => box.append(tiny(n, labelColor(n))));
      // the note's first words and the reminder's time, read without opening the chat
      if (r.remind) box.append(tiny('⏰ ' + remindShort(r.remind.at), r.remind.at <= Date.now() ? '#e53935' : '#1e88e5', r.remind.at <= Date.now()));
      if (r.note) box.append(noteChip(tiny, r.note, pal().mut, 150));
      layer.append(box);
    });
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
  const OPEN = new Set(['new', 'work', 'wait']);
  const metaOf = (key, name) => meta.chats[key] || meta.chats['n:' + name] || null;
  const row = (key, name, unread, last, t, m) => ({
    key, name: name.slice(0, 80), unread, last: norm(last).slice(0, 90), t,
    status: (m && m.status) || '', labels: ((m && m.labels) || []).map((n) => ({ name: n, color: labelColor(n) })), note: !!(m && m.note),
    nt: m && m.note ? noteLine(m.note) : '', rem: (m && m.remind && m.remind.at) || 0,
    w: !!unread || !!(m && (OPEN.has(m.status) || m.labels.length)),
  });
  // «Входящие» get the chats that wait (w), «Все чаты» every chat: up to 60 of each kind
  const cap = (out) => { out.sort((a, b) => b.t - a.t); return out.filter((r) => r.w).slice(0, 60).concat(out.filter((r) => !r.w).slice(0, 60)); };
  window.__hvInboxScan = () => {
    const st = store(); const out = [];
    if (st) {
      for (const chat of models(st.Chat)) {
        if (!chat || !chat.id || chat.isNewsletter || chat.isBroadcast || chat.archive) continue;
        const key = String(chat.id._serialized || chat.id);
        const name = norm(chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.pushname)) || '') || ('+' + (chat.id.user || ''));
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
    const r = name && rows().find((x) => rowName(x) === name);
    if (!r) return false;
    const t = r.querySelector('[role="gridcell"], .nm') || r;
    for (const type of ['mousedown', 'mouseup', 'click']) t.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    return true;
  };

  // ---- Сортировка чатов: our own list over WhatsApp's, in the user's order. WhatsApp's list is
  // virtual and React's, so it is not reordered: ours covers it and opens chats through WhatsApp.
  // Searching (text in WhatsApp's search) or «Как в WhatsApp» shows WhatsApp's list again.
  const SORT_NAMES = { pinned: 'закреплённые', unread: 'непрочитанные', status: 'статус', labels: 'метки', done: '«Готово» в конце' };
  const STATUS_RANK = { new: 0, work: 1, wait: 2, '': 3, done: 4 };
  const activeRules = () => (sortCfg && sortCfg.enabled ? (sortCfg.rules || []).filter((r) => r.on).map((r) => r.id) : []);
  const allChats = () => {
    const st = store(); const out = [];
    if (st) {
      const act = activeId();
      for (const chat of models(st.Chat)) {
        if (!chat || !chat.id || chat.archive || chat.isNewsletter || chat.isBroadcast) continue;
        const key = String(chat.id._serialized || chat.id);
        const name = norm(chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.pushname)) || '') || ('+' + (chat.id.user || ''));
        const lm = models(chat.msgs).filter((x) => x && x.id && !x.isNotification).pop();
        const last = lm ? (lm.type === 'chat' ? lm.body : (MEDIA[lm.type] || 'Вложение') + (lm.caption ? ': ' + lm.caption : '')) : '';
        let pic = '';
        try { const p = chat.contact && chat.contact.profilePicThumb; pic = (p && (p.eurl || p.img || (p.attributes && p.attributes.eurl))) || ''; } catch (e) { pic = ''; }
        out.push({ key, name, unread: Math.max(0, chat.unreadCount || 0), last: norm(last), mine: !!(lm && lm.id.fromMe), t: chat.t || 0, pin: !!chat.pin, group: !!chat.isGroup, muted: !!(chat.mute && chat.mute.expiration), pic, on: key === act, m: metaOf(key, name) });
      }
    } else {
      // the preview page: its list
      const cur = headerName();
      rows().forEach((r, i) => {
        const name = rowName(r);
        const msg = r.querySelector('.msg');
        out.push({ key: 'n:' + name, name, unread: Number((r.querySelector('.cnt') || {}).textContent) || 0, last: norm(msg && msg.textContent).replace(/^✓✓\s*/, ''), mine: !!(msg && msg.querySelector('.tk')),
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
      if (r === 'status') return STATUS_RANK[m.status || ''] ?? 3;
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
  // Blue double tick as in WhatsApp, built with createElementNS (the page may
  // refuse innerHTML under Trusted Types).
  const readTicks = () => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 11');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '11');
    svg.style.cssText = 'display:inline-block;vertical-align:-1px;margin-right:4px';
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('fill', '#53bdeb');
    path.setAttribute('d', 'M11.07.65 10.4.13a.48.48 0 0 0-.67.08L4.55 6.86 2.15 4.6a.48.48 0 0 0-.68.02l-.56.6a.48.48 0 0 0 .02.68l3.17 2.96c.2.19.52.17.7-.05L11.15 1.3a.48.48 0 0 0-.08-.66zM15.07.65 14.4.13a.48.48 0 0 0-.67.08L7.55 6.86l-.53-.5-.95 1.12 1.27 1.18c.2.19.52.17.7-.05L15.15 1.3a.48.48 0 0 0-.08-.66z');
    svg.append(path);
    return svg;
  };
  const drawSort = () => {
    const side = document.querySelector('#pane-side') || document.querySelector('#list');
    const rules = activeRules();
    const want = side && rules.length && !nativeShown && !searching();
    if (!want) { if (sortBox) { sortBox.remove(); sortBox = null; } return false; }
    const p = pal(); const rc = side.getBoundingClientRect();
    // the list column is hidden (iPhone: a chat is open) — drop the old list, or it stays over the chat
    if (!rc.width || !rc.height) { if (sortBox) { sortBox.remove(); sortBox = null; } return false; }
    const list = sortChats(allChats(), rules).slice(0, 300);
    const sig = JSON.stringify([Math.round(rc.left), Math.round(rc.top), Math.round(rc.width), Math.round(rc.height), dark(), rules, list.map((c) => [c.key, c.unread, c.last, c.t, c.on, c.m, c.pic]), meta.labels]);
    if (sortBox && sortBox.dataset.sig === sig && sortBox.isConnected) return true;
    const scroll = sortBox ? sortBox.querySelector('.hv-sl').scrollTop : 0;
    if (!sortBox) { sortBox = el('div'); sortBox.id = 'hv-sort'; document.body.append(sortBox); }
    sortBox.dataset.sig = sig;
    sortBox.setAttribute('style', `position:fixed;z-index:40;left:${rc.left}px;top:${rc.top}px;width:${rc.width}px;height:${rc.height}px;display:flex;flex-direction:column;background:${p.bg};color:${p.fg};font:14px/1.35 "Segoe UI","Helvetica Neue",Helvetica,Arial,sans-serif`);
    sortBox.textContent = '';
    const bar = el('div', `flex:none;display:flex;align-items:center;gap:8px;padding:6px 20px 8px;font-size:12.5px;color:${p.mut}`);
    bar.append(el('span', 'flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', '⇅ Сортировка: ' + rules.map((r) => SORT_NAMES[r]).join(', ')));
    const nat = el('button', `flex:none;border:0;background:none;font:inherit;font-weight:500;color:#00a884;cursor:pointer;padding:2px 4px`, 'Как в WhatsApp');
    nat.title = 'Показать список WhatsApp как есть (до перезагрузки страницы). Отключить совсем: Настройки Hivo WA → Сортировка чатов';
    nat.addEventListener('click', () => { nativeShown = true; draw(); });
    bar.append(nat);
    const sl = el('div', 'flex:1;overflow-y:auto;padding:0 8px'); sl.className = 'hv-sl';
    list.forEach((c) => {
      const m = c.m || {};
      const row = el('div', `display:flex;align-items:center;gap:13px;height:72px;padding:0 12px;border-radius:10px;cursor:pointer;${c.on ? `background:${p.hov2 || (dark() ? '#2a3942' : '#f0f2f5')}` : ''}`);
      row.onmouseenter = () => { if (!c.on) row.style.background = dark() ? '#202c33' : '#f5f6f6'; };
      row.onmouseleave = () => { if (!c.on) row.style.background = ''; };
      row.addEventListener('click', () => { window.__hvOpenChat(c.key); });
      const av = el('div', `flex:none;width:49px;height:49px;border-radius:50%;background:${dark() ? '#6a7175' : '#dfe5e7'} url("${c.pic || (c.group ? AV_GROUP : AV_PERSON)}") center/cover no-repeat`);
      const mid = el('div', `flex:1;min-width:0;align-self:stretch;display:flex;flex-direction:column;justify-content:center;gap:2px;border-bottom:1px solid ${c.on ? 'transparent' : p.line}`);
      const top = el('div', 'display:flex;align-items:center;gap:8px');
      top.append(el('span', 'flex:1;min-width:0;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', c.name));
      top.append(el('span', `flex:none;font-size:12px;color:${c.unread ? (dark() ? '#00a884' : '#1fa855') : p.mut}`, c.time || ago(c.t)));
      const bot = el('div', 'display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden');
      const pv = el('span', `flex:1;min-width:0;font-size:14px;color:${p.mut};white-space:nowrap;overflow:hidden;text-overflow:ellipsis`);
      if (c.mine) pv.append(readTicks());
      pv.append(document.createTextNode(c.last || ''));
      bot.append(pv);
      const st = STATUSES.find((x) => x.id === m.status);
      const tiny = (t, col, solid) => el('span', `flex:none;height:17px;line-height:17px;padding:0 7px;border-radius:9px;font:600 11px system-ui,-apple-system,"Segoe UI",sans-serif;white-space:nowrap;${solid ? `background:${col};color:#fff` : `background:color-mix(in srgb, ${col} 16%, ${p.bg});color:${col}`}`, t);
      if (st) bot.append(tiny(st.name, st.color, true));
      (m.labels || []).slice(0, 2).forEach((n) => bot.append(tiny(n, labelColor(n))));
      if (m.remind) bot.append(tiny('⏰ ' + remindShort(m.remind.at), m.remind.at <= Date.now() ? '#e53935' : '#1e88e5', m.remind.at <= Date.now()));

      if (c.pin) bot.append(el('span', `flex:none;color:${p.mut};font-size:13px`, '📌'));
      if (c.unread) bot.append(el('span', `flex:none;min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:${dark() ? '#00a884' : '#25d366'};color:${dark() ? '#111b21' : '#fff'};font-weight:600;font-size:12px;line-height:20px;text-align:center`, String(c.unread)));
      mid.append(top, bot);
      // the note's first words on a line of their own, read without opening the chat
      if (m.note) { const nl = el('div', `font-size:13px;font-style:italic;color:${p.mut};white-space:nowrap;overflow:hidden;text-overflow:ellipsis`, '📝 ' + noteLine(m.note)); nl.title = m.note; mid.append(nl); row.style.height = '88px'; }
      row.append(av, mid); sl.append(row);
    });
    sortBox.append(bar, sl);
    sl.scrollTop = scroll;
    return true;
  };

  let queued = false;
  const draw = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { drawStrip(); if (drawSort()) { if (layer) { layer.textContent = ''; layer.dataset.sig = ''; } } else drawList(); } catch (e) { /* the page is changing */ } }); };
  new MutationObserver(draw).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  addEventListener('resize', draw); document.addEventListener('scroll', draw, true);
  addEventListener('storage', (e) => { if (e.key === KEY) { meta = load(); draw(); } });
  setInterval(draw, 1500);
  draw();
})();
