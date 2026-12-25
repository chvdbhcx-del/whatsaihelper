// Автоповтор in a WhatsApp page (web.whatsapp.com), run by Hivo WA with webview.eval() about once
// a second until it reports (repeat.rs). Like autoreply.js / broadcast.js it never waits on its
// own timers (a hidden page gets them throttled) and reports through the page title (no IPC).
// Shared with Hivo WA for Android (it copies this file at build time).
//
// job.mode:
//   'scan' — reads WhatsApp's own chat list (its in-page data, not the screen): private chats
//            where every loaded message is ours (the client has not written anything), active
//            since job.since; plus the state of the chats in job.keys (did the client answer, did
//            we write again). Also draws the strip «Автоповтор через …» above the message field
//            of an open chat from job.bar, and hands back what its buttons were pressed for.
//            Changes nothing in WhatsApp.
//   'send' — opens chat job.key, checks once more that it still holds only our message(s)
//            (job.out = how many) and no draft, puts job.text into the message field as a normal
//            new message and presses send, then checks it appeared as our last message.
//
// WhatsApp's data: web.whatsapp.com keeps its chats in the module «WAWebCollections» (Chat, Msg),
// reached through its module loader (window.require). Older builds: the webpack chunk list. If
// neither is there (WhatsApp changed), scan reports 'no_store' and nothing is ever sent.
// The send step works on the screen like a person: the open chat's field (#main footer), the
// send button, and checks the chat did not change under it.
(() => {
  const job = __JOB__;
  const TAG = '⁣HVR:';
  let s = window.__hvr;
  if (!s || s.nonce !== job.nonce) s = window.__hvr = { nonce: job.nonce, t: Date.now(), phase: 'start', done: null, oldTitle: s && s.oldTitle };
  const report = (r) => {
    const text = TAG + job.nonce + ':' + JSON.stringify(r);
    if (window.__hvSay && window.__hvSay(text)) return; // too long for a title (guard.rs)
    if (!document.title.startsWith(TAG)) s.oldTitle = document.title;
    document.title = text;
  };
  if (s.done) { report(s.done); return; }
  const age = Date.now() - s.t;
  const go = (phase) => { s.phase = phase; s.t = Date.now(); };
  const fin = (r, extra) => { s.done = Object.assign({ r }, extra || {}); report(s.done); };
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (el) => !!el && el.isConnected && el.getClientRects().length > 0;
  // The field's text; an emoji may be a picture there, its alt is the emoji itself.
  const said = (el) => {
    if (!el || !el.querySelector('img')) return norm(el && el.innerText);
    const c = el.cloneNode(true);
    c.querySelectorAll('img').forEach((i) => i.replaceWith(i.getAttribute('data-plain-text') || i.alt || ''));
    c.querySelectorAll('br').forEach((b) => b.replaceWith(' '));
    c.querySelectorAll('p, div').forEach((b) => b.append(' '));
    return norm(c.textContent);
  };
  // The field holds exactly this text. Emoji that WhatsApp draws as a background are not in the field's text.
  const plain = (t) => norm(t.replace(/[\uFE0F\u200B]/g, ''));
  const bare = (t) => norm(t.replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|[\u{1F1E6}-\u{1F1FF}\uFE0F\u200B\u200D]/gu, ''));
  const same = (have, want) => plain(have) === plain(want) || (!!have && have === bare(have) && have === bare(want));

  // The last time the user touched this page with a real key or pointer (not our script).
  if (!window.__hvaIn) {
    window.__hvaIn = Date.now();
    const mark = (e) => { if (e.isTrusted) window.__hvaIn = Date.now(); };
    for (const ev of ['keydown', 'pointerdown', 'wheel', 'touchstart']) window.addEventListener(ev, mark, { capture: true, passive: true });
  }

  // ---------- WhatsApp's own data ----------
  function store() {
    if (window.__hvrStore && window.__hvrStore.Chat) return window.__hvrStore;
    let coll = null; let cmd = null;
    try {
      if (typeof window.require === 'function') {
        coll = window.require('WAWebCollections');
        try { cmd = window.require('WAWebCmd'); } catch (e) { cmd = null; }
      }
    } catch (e) { coll = null; }
    if (!coll || !coll.Chat) {
      // older builds: webpack
      try {
        const chunk = window.webpackChunkwhatsapp_web_client;
        if (chunk && chunk.push) {
          let req = null;
          chunk.push([['__hvr' + Date.now()], {}, (r) => { req = r; }]);
          if (req && req.m) {
            for (const id of Object.keys(req.m)) {
              let m = null; try { m = req(id); } catch (e) { continue; }
              if (!m) continue;
              const cand = m.default && m.default.Chat ? m.default : m;
              if (cand && cand.Chat && cand.Msg && cand.Chat.getModelsArray) coll = cand;
              if (m.Cmd && m.Cmd.openChatBottom) cmd = m;
              if (coll && cmd) break;
            }
          }
        }
      } catch (e) { /* nothing */ }
    }
    if (!coll || !coll.Chat) return null;
    window.__hvrStore = { Chat: coll.Chat, Msg: coll.Msg, Cmd: cmd && (cmd.Cmd || cmd) };
    return window.__hvrStore;
  }
  const models = (c) => (c && (c.getModelsArray ? c.getModelsArray() : c._models || c.models)) || [];
  const keyOf = (chat) => (chat.id && (chat.id._serialized || String(chat.id))) || '';
  // service lines that are not a message from anyone
  const SYSTEM = new Set(['e2e_notification', 'notification', 'notification_template', 'gp2', 'protocol', 'debug', 'unknown', 'pinned_message', 'keep_in_chat', 'reaction', 'poll_update']);
  const personal = (chat) => {
    const server = chat.id && chat.id.server;
    return !chat.isGroup && !chat.isNewsletter && !chat.isBroadcast && (server === 'c.us' || server === 'lid');
  };
  const nameOf = (chat) => norm(chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.formattedName || chat.contact.pushname)) || '')
    || ('+' + String((chat.id && chat.id.user) || '')).replace(/^\+$/, '');
  const MEDIA = { image: 'Фото', video: 'Видео', document: 'Файл', ptt: 'Голосовое', audio: 'Аудио', sticker: 'Стикер', location: 'Место', vcard: 'Контакт' };
  function info(chat) {
    const ms = models(chat.msgs).filter((m) => m && m.id && !SYSTEM.has(m.type) && !m.isNotification);
    const out = ms.filter((m) => m.id.fromMe);
    const inn = ms.length - out.length;
    const first = out[0]; const last = ms[ms.length - 1];
    let text = ''; let media = '';
    if (first) {
      if (first.type === 'chat') text = String(first.body || '');
      else { media = (MEDIA[first.type] || 'Вложение') + (first.filename ? ' ' + first.filename : ''); text = String(first.caption || ''); }
    }
    return { key: keyOf(chat), name: nameOf(chat), out_n: out.length, in_n: inn, first_t: first ? first.t : 0, last_t: last ? last.t : 0, text: text.slice(0, 4000), media };
  }
  const chatByKey = (st, key) => models(st.Chat).find((c) => keyOf(c) === key) || null;
  const activeChat = (st) => {
    try { if (st.Chat.getActive) return st.Chat.getActive() || null; } catch (e) { /* older */ }
    return models(st.Chat).find((c) => c.active) || null;
  };

  // ---------- the screen ----------
  const main = () => document.querySelector('#main');
  const composer = () => {
    const m = main(); if (!m) return null;
    const list = Array.from(m.querySelectorAll('footer [contenteditable="true"]')).filter(shown);
    return list[list.length - 1] || null;
  };
  const sendButton = () => {
    const m = main(); if (!m) return null;
    const b = m.querySelector('footer button[aria-label="Отправить"], footer button[aria-label="Send"], footer [data-icon="send"], footer [data-icon="wds-ic-send-filled"]');
    return b ? (b.closest('button, [role=button]') || b) : null;
  };
  const clear = (f) => {
    f.focus();
    document.execCommand('selectAll');
    const ev = new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true });
    f.dispatchEvent(ev);
    if (!ev.defaultPrevented) document.execCommand('delete');
  };
  // WhatsApp's field (Lexical) takes a paste but shows it only after this script has ended: an empty field right
  // after the paste does not mean it failed, and typing the text in as well would double it. A field that took the
  // paste cancels the event; true = nobody took it.
  const refused = (f, t) => {
    try {
      const dt = new DataTransfer(); dt.setData('text/plain', t);
      return f.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    } catch (e) { return true; }
  };
  // What an older version left behind: the text put in twice (or more) and never sent. Not a person's draft.
  const copies = (have, one) => { const h = have.replace(/ /g, ''); const o = one.replace(/ /g, ''); return !!o && h.length % o.length === 0 && h === o.repeat(h.length / o.length) ? h.length / o.length : 0; };
  const doubled = (have) => { const h = have.replace(/ /g, ''); return h.length >= 12 && h.length % 2 === 0 && h.slice(0, h.length / 2) === h.slice(h.length / 2); };
  const loggedOut = () => !!document.querySelector('[data-ref] canvas, canvas[aria-label*="QR"], canvas[aria-label*="Scan"]') && !document.querySelector('#pane-side');
  const LIMIT = /слишком много|слишком часто|попробуйте позже|заблокирован|ограничен|try again later|too many|banned|restricted/i;
  const limitNotice = () => Array.from(document.querySelectorAll('[role=dialog], [role=alert], [data-animate-modal-popup]')).filter(shown).map((e) => norm(e.innerText)).find((t) => LIMIT.test(t)) || '';

  // ---------- the strip above the field ----------
  function bar(st) {
    window.__hvrBar = job.bar || {};
    let el = document.getElementById('hv-rp');
    const a = st && activeChat(st);
    const want = a && window.__hvrBar[keyOf(a)];
    const m = main();
    const footer = m && m.querySelector('footer');
    if (!want || !footer) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'hv-rp';
      el.setAttribute('style', 'display:flex;align-items:center;gap:10px;padding:7px 16px;font:13px/1.35 Nunito,system-ui,-apple-system,"Segoe UI",sans-serif;'
        + 'background:var(--panel-header-background, #f0f2f5);color:var(--secondary, #667781);border-top:1px solid var(--border-stronger, rgba(134,150,160,.25));');
      el.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" style="flex:none;fill:none;stroke:#00a884;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round"><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></svg>'
        + '<span style="flex:1;min-width:0"></span>'
        + '<button data-a="now" style="flex:none;border:0;background:none;font:inherit;font-weight:600;color:color-mix(in srgb, #00a884 65%, currentColor);padding:5px 10px;border-radius:16px;cursor:pointer">Повторить сейчас</button>'
        + '<button data-a="cancel" style="flex:none;border:0;background:none;font:inherit;font-weight:500;color:inherit;padding:5px 10px;border-radius:16px;cursor:pointer">Не повторять</button>';
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b || !e.isTrusted) return;
        const k = el.dataset.key;
        (window.__hvrCmds = window.__hvrCmds || []).push({ key: k, action: b.dataset.a });
        el.remove();
        if (window.__hvrBar) delete window.__hvrBar[k];
      });
    }
    el.dataset.key = keyOf(a);
    el.querySelector('span').textContent = want;
    if (el.parentElement !== footer.parentElement || el.nextElementSibling !== footer) footer.before(el);
  }

  if (loggedOut()) return fin('logged_out');
  const st = store();
  const now = new Date();
  const clock = now.getHours() * 60 + now.getMinutes();
  const c = composer();
  const draft = !!said(c);
  const idle = Date.now() - window.__hvaIn;

  switch (job.mode) {
    case 'scan': {
      try { bar(st); } catch (e) { /* the strip is only a hint */ }
      const cmds = window.__hvrCmds || []; window.__hvrCmds = [];
      if (!st) return fin(document.querySelector('#pane-side') ? 'no_store' : 'loading', { cmds });
      const since = Number(job.since) || 0;
      const chats = []; const tracked = {};
      const want = new Set(job.keys || []);
      for (const chat of models(st.Chat)) {
        const key = keyOf(chat);
        if (want.has(key)) { const i = info(chat); tracked[key] = { in_n: i.in_n, out_n: i.out_n, name: i.name }; }
        if (!personal(chat) || (chat.t || 0) < since || chats.length >= 200) continue;
        const i = info(chat);
        if (i.out_n >= 1 && i.in_n === 0 && i.first_t >= since) chats.push(i);
      }
      return fin('scan', { chats, tracked, cmds, clock, idle, draft, focus: document.hasFocus() });
    }
    case 'send': {
      if (!st) return fin('no_store');
      const chat = chatByKey(st, job.key);
      if (!chat) return fin('no_chat');
      const i = info(chat);
      if (s.phase !== 'sent') {
        if (i.in_n > 0) return fin('replied');
        if (i.out_n !== job.out) return fin('changed', { out_n: i.out_n });
      }
      const notice = limitNotice();
      if (notice) return fin('limit', { text: notice.slice(0, 200) });
      if (s.phase === 'start') {
        const a = activeChat(st);
        if (a && keyOf(a) === job.key) return go('insert');
        if (draft && !doubled(said(c))) return fin('draft_present'); // WhatsApp keeps the left-over with its chat
        const cmd = st.Cmd;
        let ok = false;
        if (cmd && cmd.openChatBottom) {
          try { cmd.openChatBottom({ chat }); ok = true; } catch (e) { try { cmd.openChatBottom(chat); ok = true; } catch (e2) { ok = false; } }
        } else if (cmd && cmd.openChatAt) {
          try { cmd.openChatAt({ chat }); ok = true; } catch (e) { ok = false; }
        }
        if (!ok) return fin('cannot_open');
        return go('opening');
      }
      if (s.phase === 'opening') {
        const a = activeChat(st);
        if (a && keyOf(a) === job.key && composer()) return age > 600 ? go('insert') : undefined;
        return age > 10000 ? fin('not_opened') : undefined;
      }
      if (s.phase === 'insert') {
        const a = activeChat(st);
        if (!a || keyOf(a) !== job.key) return fin('interrupted');
        const f = composer();
        if (!f) return age > 6000 ? fin('no_composer') : undefined;
        const old = said(f);
        if (old && !copies(old, norm(job.text))) return fin('draft_present');
        if (old) clear(f); else f.focus();
        // a paste keeps line breaks as WhatsApp's own; if nobody takes it, type it in
        if (refused(f, job.text)) document.execCommand('insertText', false, job.text);
        s.out0 = i.out_n;
        return go('typed');
      }
      if (s.phase === 'typed') {
        const f = composer();
        if (!f) return fin('no_composer');
        const a = activeChat(st);
        if (!a || keyOf(a) !== job.key) return fin('interrupted');
        const have = said(f); const want = norm(job.text);
        if (!have) return age > 3000 ? fin('insert_failed') : undefined;
        if (!same(have, want)) {
          if (age < 2000) return undefined;
          // only our own text is taken out; what a person typed meanwhile stays
          if (!want.startsWith(have) && !copies(have, want)) return fin('draft_present');
          clear(f);
          return fin('insert_failed', { have: have.slice(0, 80) });
        }
        const b = sendButton();
        if (!b) { if (age <= 4000) return undefined; clear(f); return fin('no_send_button'); }
        b.click();
        return go('sent');
      }
      if (s.phase === 'sent') {
        const now2 = info(chat);
        if (now2.out_n > (s.out0 || 0)) return fin('ok');
        const n = limitNotice(); if (n) return fin('limit', { text: n.slice(0, 200) });
        return age > 12000 ? fin('unclear') : undefined;
      }
      return fin('error');
    }
    default:
      return fin('error');
  }
})();
