// web.whatsapp.com on a phone screen (Android only). WhatsApp Web is a desktop page: the chat list and the open
// chat side by side. On a narrow screen this shows one of them at a time, like the WhatsApp app: the list, and
// the chat once one is open; Android's «back» closes the chat (window.__hvBack, called by MainActivity).
// The page is React's, so nothing here edits its nodes: only classes on <html> and our own stylesheet, which
// find the two panes as the ancestors of #side and #main under their common parent.
(() => {
  if (window.top !== window || window.__hvPhoneOn) return;
  window.__hvPhoneOn = true;
  const NARROW = 760;
  const css = `
html.hv-narrow, html.hv-narrow body { min-width: 0 !important; }
html.hv-narrow .hv-app { min-width: 0 !important; max-width: none !important; width: 100% !important; height: 100% !important; top: 0 !important; }
html.hv-narrow .hv-side-pane { flex: 1 1 100% !important; max-width: none !important; width: 100% !important; min-width: 0 !important; }
html.hv-narrow .hv-main-pane { flex: 1 1 100% !important; max-width: none !important; width: 100% !important; min-width: 0 !important; }
html.hv-narrow.hv-chat .hv-side-pane, html.hv-narrow:not(.hv-chat) .hv-main-pane { display: none !important; }
html.hv-narrow:not(.hv-chat) #pane-side::after { content: ""; display: block; height: 86px; } /* room for the floating capsule (MainActivity.DOCK_SPACE) */
html.hv-narrow .hv-extra-pane { position: fixed !important; inset: 0 !important; z-index: 50 !important; max-width: none !important; width: 100% !important; }
`;
  const root = document.documentElement;
  let tagged = null;
  const style = () => {
    if (document.getElementById('hv-phone-css')) return;
    const s = document.createElement('style');
    s.id = 'hv-phone-css';
    s.textContent = css;
    (document.head || root).appendChild(s);
  };
  // the child of `top` that holds `el`
  const under = (el, top) => { while (el && el.parentElement !== top) el = el.parentElement; return el; };
  const common = (a, b) => { const seen = new Set(); for (let x = a; x; x = x.parentElement) seen.add(x); for (let y = b; y; y = y.parentElement) if (seen.has(y)) return y; return null; };
  function mark() {
    const narrow = window.innerWidth < NARROW;
    root.classList.toggle('hv-narrow', narrow);
    const side = document.getElementById('side');
    const main = document.getElementById('main');
    root.classList.toggle('hv-chat', !!main);
    if (!narrow || !side) return;
    style();
    // the panes: the children of the row that holds the list and (when a chat is open) the chat
    let row = null;
    if (main) row = common(side, main);
    else if (tagged && tagged.isConnected && tagged.contains(side)) row = tagged.parentElement;
    else {
      // no chat yet: the list's pane is the highest ancestor that is still narrower than the page
      let x = side;
      while (x.parentElement && x.parentElement !== document.body && x.parentElement.getBoundingClientRect().width <= x.getBoundingClientRect().width + 4) x = x.parentElement;
      row = x.parentElement;
    }
    if (!row) return;
    const sp = under(side, row);
    if (sp && sp !== tagged) {
      document.querySelectorAll('.hv-side-pane').forEach((e) => e.classList.remove('hv-side-pane'));
      sp.classList.add('hv-side-pane');
      tagged = sp;
    }
    if (main) {
      const mp = under(main, row);
      if (mp && !mp.classList.contains('hv-main-pane')) {
        document.querySelectorAll('.hv-main-pane').forEach((e) => e.classList.remove('hv-main-pane'));
        mp.classList.add('hv-main-pane');
      }
      // a third pane (contact info, search in chat) takes the whole screen over the chat
      for (const c of row.children) if (c !== sp && c !== mp && c.getBoundingClientRect().width > 0) c.classList.add('hv-extra-pane');
    }
    const app = row.parentElement;
    if (app && app !== document.body && !app.classList.contains('hv-app')) app.classList.add('hv-app');
  }
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { mark(); } catch (e) { /* the page changed */ } }); };
  new MutationObserver(later).observe(root, { childList: true, subtree: true });
  window.addEventListener('resize', later);
  // «back»: close what is open over the chat, then the chat itself (WhatsApp closes both on Escape)
  window.__hvBack = () => {
    if (!root.classList.contains('hv-narrow')) return false;
    const open = document.querySelector('[role="dialog"], [data-animate-modal-popup="true"], .hv-extra-pane') || document.getElementById('main');
    if (!open) return false;
    const t = document.activeElement && document.activeElement !== document.body ? document.activeElement : (document.getElementById('main') || document.body);
    for (const type of ['keydown', 'keyup']) t.dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
    return true;
  };
})();
