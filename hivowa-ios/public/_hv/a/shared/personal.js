// Скопировано из hivowa/src/personal.js (HEAD, 578d958) скриптом hivowa-ios/tools/sync-shared.sh. Не править здесь.
// «Только личные сообщения» for one account (its menu in the rail): the account's counter and its
// Windows notifications count only private chats, not groups, communities or channels. WhatsApp's
// own page is not changed: its title «(N) WhatsApp» (which Hivo WA reads for the counter) gets the
// number of private chats with unread messages, and notifications of group chats are not shown.
// Injected into every account page at start (main.rs) with this account's setting;
// window.__hvPersonalSet(on) changes it at once.
(() => {
  if (window.__hvPersonalOn !== undefined) return;
  window.__hvPersonalOn = (function () { try { return !!window.parent.__hvHost.personal(window.__hvAccount); } catch (e) { return false; } })();
  const models = (c) => (c && (c.getModelsArray ? c.getModelsArray() : c._models || c.models)) || [];
  const chats = () => { try { const C = window.require && window.require('WAWebCollections'); return C && C.Chat ? models(C.Chat) : null; } catch (e) { return null; } };
  const personal = (c) => c && c.id && !c.isGroup && !c.isNewsletter && !c.isBroadcast && (c.id.server === 'c.us' || c.id.server === 'lid');
  const personalUnread = () => {
    const all = chats();
    return all ? all.filter((c) => personal(c) && !c.archive && ((c.unreadCount || 0) > 0 || c.markedUnread)).length : null;
  };
  // the title: WhatsApp writes «(N) WhatsApp»; with the setting on, N is private chats only
  const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
  const fix = (t) => {
    if (!window.__hvPersonalOn || typeof t !== 'string' || t.startsWith('\u2063')) return t;
    const m = t.match(/^\((\d+)\)\s*(.*)$/);
    const rest = m ? m[2] : t;
    if (!/whatsapp/i.test(rest)) return t;
    const n = personalUnread();
    if (n === null) return t;
    return n ? `(${n}) ${rest}` : rest;
  };
  if (desc && desc.set) {
    Object.defineProperty(document, 'title', {
      configurable: true,
      get() { return desc.get.call(document); },
      set(v) { desc.set.call(document, fix(v)); },
    });
  }
  const refresh = () => { try { const t = desc.get.call(document); const f = fix(t.replace(/^\(\d+\)\s*/, (s) => s)); if (f !== t) desc.set.call(document, f); } catch (e) { /* not yet */ } };
  setInterval(refresh, 2000);
  window.__hvPersonalSet = (on) => {
    window.__hvPersonalOn = !!on;
    // back to WhatsApp's own number: count all chats with unread messages again
    if (!on) { const all = chats(); if (all) { const n = all.filter((c) => !c.archive && ((c.unreadCount || 0) > 0 || c.markedUnread)).length; const rest = desc.get.call(document).replace(/^\(\d+\)\s*/, ''); desc.set.call(document, n ? `(${n}) ${rest}` : rest); } }
    else refresh();
  };
  // notifications: WhatsApp shows them with `new Notification(title, …)` from the page; a group's
  // title is the group's name
  const N = window.Notification;
  if (typeof N === 'function') {
    const isGroupTitle = (title) => {
      const all = chats(); if (!all) return false;
      const t = String(title || '').trim();
      const c = all.find((x) => (x.formattedTitle || x.name || '') === t);
      return !!(c && !personal(c));
    };
    // «Тихие часы»: [from, to] in minutes since midnight by the computer's clock, or nothing (main.rs)
    const quiet = () => {
      const q = window.__hvQuiet; if (!Array.isArray(q)) return false;
      const d = new Date(), m = d.getHours() * 60 + d.getMinutes(), [a, b] = q;
      return a === b || (a < b ? m >= a && m < b : m >= a || m < b);
    };
    const Wrapped = function (title, opts) {
      if (quiet() || (window.__hvPersonalOn && isGroupTitle(title))) {
        // a silent stand-in: the page gets an object to work with, no notification is shown
        const fake = new EventTarget(); fake.close = () => {}; fake.title = title; fake.body = (opts && opts.body) || '';
        return fake;
      }
      // «Блокировка»: while the app is locked nobody reads who wrote what from the corner of the screen
      if (window.__hvLocked) return new N('Hivo WA', { body: 'Новое сообщение', tag: 'hivo-locked', silent: !!(opts && opts.silent) });
      return new N(title, opts);
    };
    Object.defineProperty(Wrapped, 'permission', { get: () => N.permission });
    Wrapped.requestPermission = N.requestPermission.bind(N);
    Wrapped.prototype = N.prototype;
    try { window.Notification = Wrapped; } catch (e) { /* read-only */ }
  }
})();
