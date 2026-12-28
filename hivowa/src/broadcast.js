// One step of sending one broadcast message in a WhatsApp page (web.whatsapp.com), run by Hivo WA
// with webview.eval() about once a second until it reports. Hivo WA drives the timing from Rust: a
// hidden page gets its timers throttled, so this script never waits on its own timers.
//
// It does what a person does by hand: opens the chat with the number through WhatsApp's own link
// (web.whatsapp.com/send?phone=…, the page reloads and WhatsApp opens the chat or says the number
// is not on WhatsApp; nobody is added to contacts), puts the text into the message field as a
// normal new message (not a forward) and presses send.
// Photos and documents: Hivo WA puts their bytes into window.__hvbParts beforehand (base64 pieces);
// they are pasted into the field the way a pasted file is, WhatsApp opens its preview with a
// caption field, the text goes into the caption and the preview's send button sends them.
// Bold, italic, strikethrough: broadcast.rs takes the user's **…**, __…__, ~~…~~ out of the text
// and passes where they were (job.marks, UTF-16 offsets); WhatsApp's own marks *…*, _…_, ~…~ are
// put back around those pieces, so WhatsApp formats them itself.
// The result goes back through the page title: the WhatsApp page has no IPC (see main.rs). Its
// state survives the page reload in sessionStorage (same nonce).
// job.here (the auto-reply, autoreply.rs): no search, the chat that is open now gets the text;
// a draft in its field is left alone (draft_present), and after the send the step checks that the
// text appeared as our last message (`appeared`).
(() => {
  const job = __JOB__;
  const TAG = '⁣HVB:';
  const SS = 'hvb-step';
  let s = window.__hvb;
  if (!s || s.nonce !== job.nonce) {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(SS) || 'null'); } catch (e) { saved = null; }
    s = window.__hvb = saved && saved.nonce === job.nonce
      ? Object.assign(saved, { t: saved.phase === 'nav' ? saved.t : Date.now() })
      : { nonce: job.nonce, phase: job.here ? 'insert' : 'start', t: Date.now(), done: null, tries: 0, oldTitle: s && s.oldTitle };
  }
  const keep = () => { try { sessionStorage.setItem(SS, JSON.stringify(Object.assign({}, s, { oldTitle: '' }))); } catch (e) { /* private mode */ } };
  const report = (r) => {
    const text = TAG + job.nonce + ':' + JSON.stringify(r);
    if (window.__hvSay && window.__hvSay(text)) return; // too long for a title (guard.rs)
    if (!document.title.startsWith(TAG)) s.oldTitle = document.title;
    document.title = text;
  };
  if (s.done) { report(s.done); return; }

  const now = Date.now();
  const age = now - s.t;
  const go = (phase) => { s.phase = phase; s.t = Date.now(); keep(); };
  const fin = (r, extra) => { s.done = Object.assign({ r, phase: s.phase }, extra || {}); try { sessionStorage.removeItem(SS); } catch (e) { /* */ } report(s.done); };
  const shown = (el) => !!el && el.isConnected && el.getClientRects().length > 0;
  const all = (sel, root) => Array.from((root || document).querySelectorAll(sel)).filter(shown);
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();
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
  const text = (el) => (el && el.isContentEditable ? said(el) : norm(el && (el.innerText || el.textContent)));

  // WhatsApp telling the account to slow down or that it is restricted.
  const LIMIT = /слишком много|слишком часто|попробуйте позже|повторите попытку позже|ограничен|заблокирован|подозрительн|спам|превышен|лимит|too many|try again later|banned|restricted/i;
  const notices = () => all('[role=dialog], [role=alert], [data-animate-modal-popup], [data-animate-modal-body]').map(text).filter(Boolean);
  const limitNotice = () => notices().find((t) => LIMIT.test(t) && !(s.seen || []).includes(t));
  // «Номер телефона, переданный по ссылке, недействителен» / «Phone number shared via url is invalid»
  const INVALID = /недействител|не зарегистрирован|нет в whatsapp|invalid|not on whatsapp/i;
  const main = () => document.querySelector('#main');
  const composer = () => {
    const m = main(); if (!m) return null;
    const list = all('footer [contenteditable="true"]', m);
    return list[list.length - 1] || null;
  };
  const chatKey = () => { const m = main(); const h = m && m.querySelector('header'); return h ? text(h).slice(0, 120) : ''; };
  const loggedOut = () => !document.querySelector('#pane-side') && !!document.querySelector('canvas');
  // The text with WhatsApp's own marks around the user's bold / italic / struck pieces.
  const marks = job.marks || [];
  const waText = () => {
    if (!marks.length) return job.text;
    const f = Array.from({ length: job.text.length }, () => '');
    for (const m of marks) for (let k = m.offset; k < m.offset + m.length && k < f.length; k++) if (!f[k].includes(m.kind)) f[k] += m.kind;
    const runs = [];
    for (let k = 0; k < job.text.length; k++) {
      const key = ['b', 'i', 's'].filter((x) => f[k].includes(x)).join('');
      const last = runs[runs.length - 1];
      if (last && last[1] === key) last[0] += job.text[k]; else runs.push([job.text[k], key]);
    }
    const W = { b: '*', i: '_', s: '~' };
    return runs.map(([t, k]) => {
      if (!k || !t.trim()) return t;
      // the marks hug the words: spaces stay outside
      const lead = t.match(/^\s*/)[0], tail = t.match(/\s*$/)[0], core = t.trim();
      let o = core; for (const x of k) o = W[x] + o + W[x];
      return lead + o + tail;
    }).join('');
  };
  const want = waText();
  const clear = (c) => {
    c.focus();
    document.execCommand('selectAll');
    const ev = new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true });
    c.dispatchEvent(ev);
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
  const put = (c, t) => {
    c.focus();
    if (refused(c, t)) document.execCommand('insertText', false, t);
  };
  // What the Автоповтор of build 162 and older left in a chat: a whole message put in twice and never sent (WhatsApp
  // keeps it with the chat). A person's draft is not that: long halves of several words, the same to the letter.
  const leftover = (have) => {
    const h = have.replace(/ /g, ''); const n = h.length / 2;
    return n >= 12 && n % 1 === 0 && h.slice(0, n) === h.slice(n) && have.split(' ').length > 3;
  };
  const files = job.files || [];
  const buildFiles = () => {
    const P = (window.__hvbParts || {})[job.nonce];
    if (!P) return null;
    const out = [];
    for (let i = 0; i < files.length; i++) {
      const chunks = [];
      for (let j = 0; j < files[i].parts; j++) {
        const b64 = P[i + ':' + j];
        if (b64 === undefined) return null;
        const bin = atob(b64);
        const u = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
        chunks.push(u);
      }
      out.push(new File(chunks, files[i].name, { type: files[i].type || 'application/octet-stream', lastModified: Date.now() }));
    }
    return out;
  };
  const SEND = 'button[aria-label="Отправить"], button[aria-label="Send"], [data-icon="send"], [data-icon="wds-ic-send-filled"], [aria-label="Отправить"][role=button], [aria-label="Send"][role=button]';
  const sendIn = (root) => { const b = all(SEND, root)[0]; return b ? (b.closest('button, [role=button]') || b) : null; };
  // the media preview WhatsApp opens over the chat after a pasted file: its caption field and send button
  const preview = () => {
    const ce = all('[contenteditable="true"]').filter((e) => !e.closest('#main footer') && !e.closest('#side') && !e.closest('#pane-side'));
    const cap = ce[ce.length - 1] || null;
    const btns = all(SEND).map((b) => b.closest('button, [role=button]') || b).filter((b) => !b.closest('#main footer'));
    return { cap, btn: btns[btns.length - 1] || null };
  };
  const lastOut = () => { const m = main(); const outs = m ? all('.message-out', m) : []; return outs[outs.length - 1] || null; };

  if (loggedOut()) return fin('logged_out');
  const limit = s.phase !== 'start' && s.phase !== 'nav' && limitNotice();
  if (limit && /не принимает|только (от )?контакт|нельзя написать|blocked/i.test(limit)) return fin('recipient_blocked', { text: limit.slice(0, 200) });
  if (limit) return fin(['send', 'sent', 'settle'].includes(s.phase) ? 'limited_after_send' : 'limited', { text: limit.slice(0, 200) });

  switch (s.phase) {
    case 'start': {
      if (!location.host.endsWith('whatsapp.com') || !document.querySelector('#app')) {
        return age > 15000 ? fin('no_search', { text: 'не страница WhatsApp: ' + location.href }) : undefined;
      }
      if (!document.querySelector('#pane-side')) return age > 30000 ? fin('no_search', { text: norm(document.title).slice(0, 120) }) : undefined;
      const digits = String(job.phone || '').replace(/\D/g, '');
      if (digits.length < 7) return fin('not_found');
      s.seen = notices();
      s.prevKey = chatKey();
      go('nav');
      location.href = 'https://web.whatsapp.com/send?phone=' + digits;
      return undefined;
    }
    case 'nav': {
      // after the reload: wait for WhatsApp, then for the chat or its «number is invalid» window
      if (!document.querySelector('#pane-side')) return age > 60000 ? fin('chat_not_opened', { text: 'WhatsApp долго загружается' }) : undefined;
      const bad = notices().find((t) => INVALID.test(t));
      if (bad) {
        const dlg = all('[role=dialog], [data-animate-modal-popup]').find((d) => INVALID.test(text(d)));
        const ok = dlg && all('button', dlg)[0];
        if (ok) ok.click();
        return fin('not_found');
      }
      const c = composer();
      if (c && age > 1500) { s.chatKey = chatKey(); return go(files.length ? 'attach' : 'insert'); }
      return age > 45000 ? fin('chat_not_opened') : undefined;
    }
    case 'insert': {
      const c = composer();
      if (!c) return fin('no_composer');
      if (job.here) s.chatKey = s.chatKey || chatKey();
      if (chatKey() !== s.chatKey) return fin('interrupted');
      if (text(c)) {
        if (s.wiped || !leftover(text(c))) return fin('draft_present');
        s.wiped = true;
        clear(c); // the field shows it empty only after this script has ended: the text goes in on the next step
        return go('insert');
      }
      if (job.here && !s.seen) s.seen = notices();
      put(c, want);
      return go('verify');
    }
    case 'verify': {
      const c = composer();
      if (!c) return fin('no_composer');
      if (chatKey() !== s.chatKey) return fin('interrupted');
      if (same(text(c), norm(want))) return go('send');
      if (age > 1500 && !s.typed) { s.typed = true; s.t = Date.now(); if (text(c)) { clear(c); put(c, want); } else document.execCommand('insertText', false, want); return; }
      if (age > 5000) { if (text(c)) clear(c); return fin('insert_failed'); }
      return;
    }
    case 'attach': {
      const c = composer();
      if (!c) return fin('no_composer');
      if (text(c)) {
        if (s.wiped || !leftover(text(c))) return fin('draft_present');
        s.wiped = true;
        clear(c);
        return go('attach');
      }
      const list = buildFiles();
      if (!list) return age > 20000 ? fin('attach_missing') : undefined;
      s.seen = notices();
      c.focus();
      const dt = new DataTransfer();
      for (const f of list) dt.items.add(f);
      c.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      delete (window.__hvbParts || {})[job.nonce];
      return go('caption');
    }
    case 'caption': {
      const p = preview();
      if (!p.btn) return age > 20000 ? fin('attach_failed', { text: 'WhatsApp не открыл окно с вложениями' }) : undefined;
      if (age < 800) return;
      if (want && p.cap) {
        if (!text(p.cap) && (!s.put || Date.now() - s.put > 3000)) { s.put = Date.now(); put(p.cap, want); return undefined; }
        if (!same(text(p.cap), norm(want))) return age > 6000 ? fin('insert_failed') : undefined;
      }
      p.btn.click();
      s.how = 'preview';
      return go('sent');
    }
    case 'send': {
      const c = composer();
      if (!c) return fin('no_composer');
      if (chatKey() !== s.chatKey || !same(text(c), norm(want))) { if (chatKey() === s.chatKey && text(c)) clear(c); return fin('interrupted'); }
      const m = main();
      const btn = sendIn(m && m.querySelector('footer'));
      if (btn) btn.click();
      else c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
      s.how = btn ? 'button' : 'enter';
      return go('sent');
    }
    case 'sent': {
      const c = composer();
      const p = s.how === 'preview' ? preview() : null;
      if (p ? !p.btn : (c && !text(c))) return go('settle');
      if (age > 4000 && s.how === 'button' && !s.enter && c) {
        s.enter = true;
        c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
        return;
      }
      if (age > (s.how === 'preview' ? (job.uploadMs || 60000) : 9000)) {
        if (c && text(c) && !p) clear(c);
        return fin('send_failed');
      }
      return;
    }
    case 'settle': {
      if (age <= 2500) return undefined;
      if (job.here) {
        const last = lastOut();
        return fin('ok', { how: s.how, appeared: !!last && text(last).includes(norm(want).slice(0, 60)) });
      }
      return fin('ok', { how: s.how });
    }
    default:
      return fin('error');
  }
})();
