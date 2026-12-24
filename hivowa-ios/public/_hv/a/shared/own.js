// Скопировано из hivowa/src/own.js (HEAD, 6d56be5) скриптом hivowa-ios/tools/sync-shared.sh. Не править здесь.
// The account's own number and its name in WhatsApp, for the list in Hivo WA's settings. The own number sits in
// the page's storage («last-wid-md»: "79990001001:12@c.us"), the name in WhatsApp's own connection model; both are
// only read. Other people see this name, not the caption of the account in Hivo WA.
// Runs in the account page at start; top frame only.
(() => {
  if (window.__hvOwn) return;
  window.__hvOwn = true;
  const ask = (f) => { try { return f() || ''; } catch (e) { return ''; } }; // still loading, or another version of the page
  const mod = (name) => ask(() => window.require(name));
  const digitsOf = (wid) => {
    const id = String((wid && (wid._serialized || (wid.user && `${wid.user}@${wid.server || 'c.us'}`))) || wid || '').replace(/"/g, '');
    const m = /^(\d{8,15})(?:[.:]\d+)*@(?:c\.us|s\.whatsapp\.net)$/.exec(id); // «@lid» is not a phone number
    return m ? m[1] : '';
  };
  const ownNumber = () => digitsOf(ask(() => localStorage.getItem('last-wid-md')))
    || digitsOf(ask(() => localStorage.getItem('last-wid')))
    || digitsOf(ask(() => mod('WAWebUserPrefsMeUser').getMaybeMePnUser()));
  const clean = (s) => Array.from(String(s || '').replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim()).slice(0, 64).join('');
  const ownName = () => clean(ask(() => mod('WAWebConnModel').Conn.pushname) || ask(() => mod('WAWebCollections').Conn.pushname));

  // It goes to Hivo WA through the title, as in labels.js; on the iPhone site the shell takes __hvOwnNumber and __hvOwnName.
  const tell = (text) => {
    const t = document.title;
    if (t.startsWith('\u2063')) { setTimeout(() => tell(text), 700); return; }
    document.title = text;
    setTimeout(() => { if (document.title === text) document.title = t; }, 30);
  };
  const look = () => {
    const digits = ownNumber();
    const name = digits ? ownName() : ''; // signed out: nothing to tell
    if (digits && digits !== window.__hvOwnNumber) {
      window.__hvOwnNumber = digits;
      if (window.top === window) tell('\u2063HVN:' + digits);
    }
    if (name && name !== window.__hvOwnName) {
      window.__hvOwnName = name;
      if (window.top === window) tell('\u2063HVU:' + name);
    }
    setTimeout(look, digits && name ? 60000 : 4000);
  };
  setTimeout(look, 3000);
})();
