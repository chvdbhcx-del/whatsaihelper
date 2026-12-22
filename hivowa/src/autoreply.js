// The auto-reply's eyes in a WhatsApp page (web.whatsapp.com), run by Hivo WA with webview.eval()
// about once a second until it reports (autoreply.rs). Like broadcast.js it never waits on its own
// timers (a hidden page gets them throttled) and reports through the page title (no IPC).
//
// job.mode:
//   'scan'  — chats with unread messages (name, key, count, group / muted), the chat that is open
//             now and its last message, how long since the user last touched this page, whether
//             the message field holds a draft. Changes nothing.
//   'open'  — opens the chat job.href (WhatsApp's chat id) / job.name, waits until it is open,
//             then reads it.
//   'read'  — reads the open chat: what it is (private / group / channel) and its last ~20
//             messages with their direction.
//   'list'  — nothing to do on a computer (the list is always beside the chat).
// It reads WhatsApp's own in-page data (module «WAWebCollections»: Chat, Msg) rather than the
// screen, the same way repeat.js does; `href` is the chat id (79991234567@c.us). If WhatsApp
// changes and the data is not found, scan finds nothing and the bot simply stays quiet; it never
// guesses where to type (the send step is broadcast.js, which checks the chat).
(() => {
  const job = __JOB__;
  const TAG = '⁣HVA:';
  if (!window.__hvaIn) {
    window.__hvaIn = Date.now();
    const mark = (e) => { if (e.isTrusted) window.__hvaIn = Date.now(); };
    for (const ev of ['keydown', 'pointerdown', 'wheel', 'touchstart']) window.addEventListener(ev, mark, { capture: true, passive: true });
  }
  let s = window.__hva;
  if (!s || s.nonce !== job.nonce) s = window.__hva = { nonce: job.nonce, t: Date.now(), phase: 'start', done: null, oldTitle: s && s.oldTitle };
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
      try {
        const chunk = window.webpackChunkwhatsapp_web_client;
        if (chunk && chunk.push) {
          let req = null;
          chunk.push([['__hva' + Date.now()], {}, (r) => { req = r; }]);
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
  const SYSTEM = new Set(['e2e_notification', 'notification', 'notification_template', 'gp2', 'protocol', 'debug', 'unknown', 'pinned_message', 'keep_in_chat', 'reaction', 'poll_update', 'call_log']);
  const group = (chat) => !!(chat.isGroup || chat.isNewsletter || chat.isBroadcast || (chat.id && /g\.us|newsletter|broadcast/.test(chat.id.server || '')));
  const nameOf = (chat) => norm(chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.formattedName || chat.contact.pushname)) || '')
    || ('+' + String((chat.id && chat.id.user) || ''));
  const muted = (chat) => { try { const m = chat.mute; return !!(m && (m.isMuted || (m.expiration && m.expiration !== 0))); } catch (e) { return false; } };
  const hm = (t) => { const d = new Date((t || 0) * 1000); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const BODY = { image: '[фото]', video: '[видео]', document: '[файл]', ptt: '[голосовое сообщение]', audio: '[аудио]', sticker: '[стикер]', location: '[место на карте]', vcard: '[контакт]', revoked: '[сообщение удалено]', ciphertext: '[ожидание сообщения]' };
  const msgOf = (m) => {
    let body = m.type === 'chat' ? String(m.body || '') : String(m.caption || '');
    if (m.type !== 'chat') body = (BODY[m.type] || '[вложение]') + (body ? ' ' + body : '');
    return { out: !!(m.id && m.id.fromMe), text: body.slice(0, 2000), t: hm(m.t) };
  };
  const msgs = (chat) => models(chat.msgs).filter((m) => m && m.id && !SYSTEM.has(m.type) && !m.isNotification).slice(-20).map(msgOf).filter((m) => m.text);
  const activeChat = (st) => {
    try { if (st.Chat.getActive) return st.Chat.getActive() || null; } catch (e) { /* older */ }
    return models(st.Chat).find((c) => c.active) || null;
  };
  const composer = () => {
    const m = document.querySelector('#main'); if (!m) return null;
    const list = Array.from(m.querySelectorAll('footer [contenteditable="true"]')).filter(shown);
    return list[list.length - 1] || null;
  };
  const loggedOut = () => !document.querySelector('#pane-side') && !!document.querySelector('canvas');
  const idle = () => Date.now() - window.__hvaIn;
  const now = new Date();
  const clock = now.getHours() * 60 + now.getMinutes();
  const chatData = (chat) => {
    const c = composer();
    const kind = group(chat) ? 'group' : 'private';
    return { href: keyOf(chat), name: nameOf(chat), sub: '', kind, messages: msgs(chat), draft: !!(c && norm(c.innerText)), composer: !!c, idle: idle(), focus: document.hasFocus(), clock };
  };

  if (loggedOut()) return fin('logged_out');
  const st = store();
  if (!st) return fin('scan', { chats: [], open: null, idle: idle(), focus: document.hasFocus(), draft: false, list: 0, narrow: false, clock });
  switch (job.mode) {
    case 'scan': {
      const chats = [];
      const all = models(st.Chat);
      for (const chat of all) {
        const n = chat.unreadCount || 0;
        if (n <= 0 || chat.archive) continue;
        chats.push({ name: nameOf(chat), href: keyOf(chat), preview: '', group: group(chat), muted: muted(chat), saved: false, unread: n });
        if (chats.length >= 20) break;
      }
      const a = activeChat(st);
      const c = composer();
      let open = null;
      if (a && c) { const m = msgs(a); open = { href: keyOf(a), name: nameOf(a), last: m[m.length - 1] || null, n: m.length }; }
      return fin('scan', { chats, open, idle: idle(), focus: document.hasFocus(), draft: !!(c && norm(c.innerText)), list: all.length, narrow: false, clock });
    }
    case 'open': {
      const chat = models(st.Chat).find((x) => (job.href && keyOf(x) === job.href)) || models(st.Chat).find((x) => nameOf(x) === job.name);
      if (!chat) return fin('no_item');
      if (s.phase === 'start') {
        const a = activeChat(st);
        if (a && keyOf(a) === keyOf(chat) && composer()) return fin('chat', chatData(chat));
        const cmd = st.Cmd;
        let ok = false;
        if (cmd && cmd.openChatBottom) {
          try { cmd.openChatBottom({ chat }); ok = true; } catch (e) { try { cmd.openChatBottom(chat); ok = true; } catch (e2) { ok = false; } }
        }
        if (!ok) return fin('not_opened', { name: '' });
        return go('wait');
      }
      if (s.phase === 'wait') {
        const a = activeChat(st);
        if (a && keyOf(a) === keyOf(chat) && composer() && age > 700) return fin('chat', chatData(chat));
        return age > 10000 ? fin('not_opened', { name: a ? nameOf(a) : '' }) : undefined;
      }
      return fin('error');
    }
    case 'list':
      return fin('list');
    case 'read': {
      const a = activeChat(st);
      if (!a || !composer()) return fin('no_chat');
      return fin('chat', chatData(a));
    }
    default:
      return fin('error');
  }
})();
