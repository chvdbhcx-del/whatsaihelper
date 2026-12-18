// Hivo WA для iPhone: мобильная раскладка WhatsApp Web и модуль «Авто-повтор».
//
// Авто-повтор. Мы первыми написали новому клиенту, а он не ответил. Через заданное время
// (по умолчанию сутки) то же сообщение уходит в чат ещё раз, один раз. iPhone не даёт сайту
// работать в фоне, поэтому проверка идёт, пока Hivo WA открыт: просроченные повторы уходят
// при следующем открытии (если с нашего сообщения прошло не больше срока + 3 суток).
//
// Данные WhatsApp берутся из внутренних модулей WhatsApp Web (window.require), как в
// библиотеке whatsapp-web.js; если WhatsApp переименует модуль, сломается только повтор.
(function () {
  "use strict";
  var KEY = "hv.repeat.v1";
  var DAY = 86400000;
  var CATCH_UP = 3 * DAY;
  var REAL = { chat: 1, image: 1, video: 1, ptt: 1, audio: 1, document: 1, sticker: 1, vcard: 1, location: 1, multi_vcard: 1 };
  var LABEL = { image: "📷 Фото", video: "🎥 Видео", ptt: "🎤 Голосовое сообщение", audio: "🎵 Аудио", document: "📄 Документ", sticker: "Стикер", vcard: "👤 Контакт", location: "📍 Геопозиция" };

  // ---------- хранилище ----------
  var DEFAULTS = {
    settings: { enabled: false, enabledAt: 0, delayHours: 24, mode: "same", customText: "Здравствуйте! Напомню о своём сообщении выше 🙂", nightHold: false, nightFrom: 21, nightTo: 9, dailyLimit: 30 },
    old: {}, // чаты, которые были до включения или где клиент уже писал: их не трогаем
    done: {}, // chatId → {ts, result}: повтор в этом чате уже был или отменён
    mine: {}, // id сообщений, отправленных повтором
    daily: { date: "", count: 0 },
    journal: [],
  };
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (s) {
        for (var k in DEFAULTS) if (!(k in s)) s[k] = JSON.parse(JSON.stringify(DEFAULTS[k]));
        s.settings = Object.assign({}, DEFAULTS.settings, s.settings);
        return s;
      }
    } catch (e) {}
    return JSON.parse(JSON.stringify(DEFAULTS));
  }
  var st = load();
  function save() {
    if (st.journal.length > 300) st.journal.length = 300;
    localStorage.setItem(KEY, JSON.stringify(st));
  }
  function log(entry) {
    entry.ts = Date.now();
    st.journal.unshift(entry);
    save();
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }

  // ---------- доступ к WhatsApp Web ----------
  function req(name) {
    try {
      return window.require && window.require(name);
    } catch (e) {
      return null;
    }
  }
  function collections() {
    var C = req("WAWebCollections");
    return C && C.Chat && C.Chat.getModelsArray ? C : null;
  }
  function isPersonal(chat) {
    var srv = chat.id && chat.id.server;
    return !chat.isGroup && (srv === "c.us" || srv === "lid");
  }
  function chatName(chat) {
    return chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.pushname)) || (chat.id && chat.id.user ? "+" + chat.id.user : "");
  }
  function msgText(m) {
    return m.body && m.type === "chat" ? m.body : m.caption || LABEL[m.type] || "Сообщение";
  }
  function realMsgs(chat) {
    var arr = chat.msgs && chat.msgs.getModelsArray ? chat.msgs.getModelsArray() : [];
    return arr.filter(function (m) {
      return REAL[m.type] && !m.isNotification && !m.revoked;
    });
  }
  function isNight(h, from, to) {
    if (from === to) return false;
    return from < to ? h >= from && h < to : h >= from || h < to;
  }

  async function sendText(chat, text) {
    var Me = req("WAWebUserPrefsMeUser");
    var Key = req("WAWebMsgKey");
    var from = chat.id.isLid && chat.id.isLid() ? Me.getMaybeMeLidUser() : Me.getMaybeMePnUser();
    var id = new Key({ from: from, to: chat.id, id: await Key.newId(), selfDir: "out" });
    var eph = req("WAWebGetEphemeralFieldsMsgActionsUtils");
    var msg = Object.assign(
      { id: id, ack: 0, body: text, from: from, to: chat.id, local: true, self: "out", t: Math.floor(Date.now() / 1000), isNewMsg: true, type: "chat" },
      eph ? eph.getEphemeralFields(chat) : {},
    );
    var res = req("WAWebSendMsgChatAction").addAndSendMsgToChat(chat, msg);
    await res[0];
    return id._serialized;
  }
  async function resend(chat, m) {
    if (st.settings.mode === "custom" && st.settings.customText.trim()) return sendText(chat, st.settings.customText.trim());
    var before = {};
    realMsgs(chat).forEach(function (x) {
      before[x.id._serialized] = 1;
    });
    // Пересылка собственного сообщения в тот же чат: текст, фото и файлы уходят как есть.
    await req("WAWebChatForwardMessage").forwardMessages({ chat: chat, msgs: [m], multicast: true, includeCaption: true, appendedText: undefined });
    var after = realMsgs(chat).filter(function (x) {
      return x.id.fromMe && !before[x.id._serialized];
    });
    return after.length ? after[after.length - 1].id._serialized : null;
  }

  // ---------- проверка ----------
  var waiting = []; // [{chatId, name, preview, sentAt, due}]
  var busy = false;
  async function scan(opts) {
    var C = collections();
    if (!C || busy) return;
    busy = true;
    try {
      var s = st.settings;
      var now = Date.now();
      var list = [];
      var chats = C.Chat.getModelsArray();
      for (var i = 0; i < chats.length; i++) {
        var chat = chats[i];
        var cid = chat.id && chat.id._serialized;
        if (!cid || !isPersonal(chat) || st.old[cid]) continue;
        var msgs = realMsgs(chat);
        if (!msgs.length) continue;
        var wasWaiting = waiting.some(function (w) {
          return w.chatId === cid;
        });
        if (msgs.some(function (m) { return !m.id.fromMe; })) {
          st.old[cid] = 1;
          if (wasWaiting && !st.done[cid]) {
            st.done[cid] = { ts: now, result: "replied" };
            log({ chatId: cid, name: chatName(chat), result: "replied" });
          }
          continue;
        }
        var ours = msgs.filter(function (m) {
          return !st.mine[m.id._serialized];
        });
        if (ours.length !== 1) {
          if (wasWaiting && !st.done[cid]) {
            st.done[cid] = { ts: now, result: "own" };
            log({ chatId: cid, name: chatName(chat), result: "own" });
          }
          if (ours.length > 1) st.old[cid] = 1;
          continue;
        }
        var m = ours[0];
        var sentAt = m.t * 1000;
        if (!s.enabled || sentAt < s.enabledAt) continue;
        if (chat.msgs.msgLoadState && chat.msgs.msgLoadState.noEarlierMsgs === false) continue; // есть непрогруженная история
        if (st.done[cid]) continue;
        var due = sentAt + s.delayHours * 3600000;
        list.push({ chatId: cid, name: chatName(chat), preview: msgText(m), sentAt: sentAt, due: due, chat: chat, msg: m });
      }
      list.sort(function (a, b) {
        return a.due - b.due;
      });
      waiting = list;
      if (s.enabled && !(opts && opts.dry)) {
        for (var j = 0; j < list.length; j++) {
          var w = list[j];
          if (w.due > now) continue;
          if (now - w.due > CATCH_UP) {
            st.done[w.chatId] = { ts: now, result: "late" };
            log({ chatId: w.chatId, name: w.name, result: "late", preview: w.preview });
            continue;
          }
          if (s.nightHold && isNight(new Date().getHours(), s.nightFrom, s.nightTo)) continue;
          if (st.daily.date !== today()) st.daily = { date: today(), count: 0 };
          if (st.daily.count >= s.dailyLimit) continue;
          await fire(w, false);
        }
      }
      save();
    } catch (e) {
      console.warn("[Hivo WA] repeat scan failed", e);
    } finally {
      busy = false;
      render();
    }
  }

  async function fire(w, manual) {
    try {
      var id = await resend(w.chat, w.msg);
      if (id) st.mine[id] = 1;
      st.done[w.chatId] = { ts: Date.now(), result: "sent" };
      if (st.daily.date !== today()) st.daily = { date: today(), count: 0 };
      st.daily.count++;
      log({ chatId: w.chatId, name: w.name, result: "sent", preview: w.preview, manual: !!manual });
      waiting = waiting.filter(function (x) {
        return x.chatId !== w.chatId;
      });
    } catch (e) {
      log({ chatId: w.chatId, name: w.name, result: "error", reason: String((e && e.message) || e), preview: w.preview });
    }
    save();
  }
  function cancel(chatId) {
    var w = waiting.find(function (x) {
      return x.chatId === chatId;
    });
    st.done[chatId] = { ts: Date.now(), result: "cancel" };
    log({ chatId: chatId, name: w ? w.name : "", result: "cancel", preview: w ? w.preview : "" });
    waiting = waiting.filter(function (x) {
      return x.chatId !== chatId;
    });
    render();
  }
  function setEnabled(on) {
    var s = st.settings;
    if (on && !s.enabled) {
      // Всё, что есть сейчас, — старые чаты: повтор только для новых, начатых после включения.
      s.enabledAt = Date.now();
      var C = collections();
      if (C)
        C.Chat.getModelsArray().forEach(function (c) {
          if (c.id && c.id._serialized) st.old[c.id._serialized] = 1;
        });
    }
    s.enabled = on;
    save();
  }

  // ---------- мобильная раскладка ----------
  var mobile = function () {
    return window.innerWidth < 760;
  };
  function markLayout() {
    var side = document.getElementById("side");
    var main = document.getElementById("main");
    document.body.classList.toggle("hv-mobile", mobile());
    document.body.classList.toggle("hv-chat", !!main);
    if (!side) return;
    var col = side;
    while (col.parentElement && col.parentElement.children.length < 2 && col.parentElement !== document.body) col = col.parentElement;
    var row = col.parentElement;
    if (!row || row === document.body) return;
    if (!col.classList.contains("hv-side-col")) {
      col.classList.add("hv-side-col");
      row.classList.add("hv-cols");
      for (var el = row; el && el !== document.documentElement; el = el.parentElement) el.style.minWidth = "0";
    }
    // Слева от списка чатов — узкая полоса разделов WhatsApp, справа — открытый чат.
    var after = false;
    Array.prototype.forEach.call(row.children, function (c) {
      if (c === col) {
        after = true;
        return;
      }
      c.classList.toggle("hv-rail", !after);
      c.classList.toggle("hv-main-col", after);
    });
    if (main) addBackButton(main);
    renderChatBar(main);
  }
  function addBackButton(main) {
    var header = main.querySelector("header");
    if (!header || header.querySelector(".hv-back")) return;
    var b = document.createElement("button");
    b.className = "hv-back";
    b.setAttribute("aria-label", "Назад к чатам");
    b.textContent = "‹";
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      e.preventDefault();
      var ev = { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true };
      (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", ev));
      setTimeout(function () {
        // если WhatsApp не закрыл чат по Esc, хотя бы показываем список
        if (document.getElementById("main")) document.body.classList.add("hv-force-list");
      }, 300);
    });
    header.insertBefore(b, header.firstChild);
  }
  document.addEventListener(
    "click",
    function (e) {
      if (e.target.closest && e.target.closest("#pane-side")) document.body.classList.remove("hv-force-list");
    },
    true,
  );

  // ---------- интерфейс ----------
  var ICON_REP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></svg>';
  var tab = "settings";
  var fab, panel;
  function esc(t) {
    return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function left(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    if (s < 60) return "меньше минуты";
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? h + " ч " + m + " мин" : m + " мин";
  }
  function when(ts) {
    var d = new Date(ts), now = new Date();
    var hm = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return "сегодня в " + hm;
    var y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return "вчера в " + hm;
    return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) + " в " + hm;
  }
  function dueText(w) {
    var ms = w.due - Date.now();
    return ms > 0 ? "через " + left(ms) : "при открытии";
  }
  var RESULT = { sent: ["повтор отправлен", "ok"], replied: ["клиент ответил", "hand"], own: ["вы написали сами", "hand"], cancel: ["отменено вами", "mute"], late: ["не отправлено: прошло больше 3 суток", "bad"], error: ["ошибка", "bad"] };

  function ensureUi() {
    if (fab) return;
    fab = document.createElement("button");
    fab.className = "hv-fab";
    fab.setAttribute("aria-label", "Авто-повтор");
    fab.addEventListener("click", function () {
      open(true);
    });
    document.body.appendChild(fab);
    panel = document.createElement("div");
    panel.className = "hv-panel";
    panel.addEventListener("click", onPanelClick);
    panel.addEventListener("change", onPanelChange);
    document.body.appendChild(panel);
  }
  function open(on) {
    ensureUi();
    panel.classList.toggle("open", on);
    if (on) scan({ dry: true });
    render();
  }
  function render() {
    if (!fab) return;
    var n = waiting.length;
    fab.innerHTML = ICON_REP + (n ? '<span class="hv-badge">' + n + "</span>" : "") + (st.settings.enabled ? '<span class="hv-dot"></span>' : "");
    fab.classList.toggle("off", !st.settings.enabled);
    if (!panel.classList.contains("open")) return;
    var s = st.settings;
    var head =
      '<div class="hv-head"><h1>Авто-повтор</h1><button class="hv-x" data-act="close" aria-label="Закрыть">✕</button></div>' +
      '<div class="hv-seg">' +
      [["settings", "Настройки"], ["waiting", "Ждут" + (n ? " · " + n : "")], ["journal", "Журнал"]]
        .map(function (t) {
          return '<button data-tab="' + t[0] + '" class="' + (tab === t[0] ? "on" : "") + '">' + t[1] + "</button>";
        })
        .join("") +
      "</div>";
    var body = "";
    if (tab === "settings") {
      body =
        '<div class="hv-card"><label class="hv-row"><div><b>Включить авто-повтор</b><small>' +
        (s.enabled ? "Повтор через " + (s.delayHours === 24 ? "сутки" : s.delayHours + " ч") + ", если клиент не ответил" : "Выключен") +
        '</small></div><input type="checkbox" class="hv-sw" data-k="enabled"' + (s.enabled ? " checked" : "") + "></label>" +
        '<p class="hv-note">Только личные чаты, начатые после включения, где пока одно ваше сообщение и ни одного от клиента. Ответил клиент или вы написали сами — повтор отменяется.</p></div>' +
        '<div class="hv-sec">Когда и что отправлять</div><div class="hv-card">' +
        '<label class="hv-row"><div><b>Повторить, если нет ответа</b></div><select data-k="delayHours">' +
        [[6, "через 6 ч"], [12, "через 12 ч"], [24, "через сутки"], [48, "через 2 суток"], [72, "через 3 суток"]]
          .map(function (o) {
            return '<option value="' + o[0] + '"' + (s.delayHours === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
          })
          .join("") +
        "</select></label>" +
        '<label class="hv-row"><div><b>Что отправить</b></div><select data-k="mode"><option value="same"' + (s.mode === "same" ? " selected" : "") + '>то же сообщение</option><option value="custom"' + (s.mode === "custom" ? " selected" : "") + ">свой текст</option></select></label>" +
        (s.mode === "custom" ? '<textarea data-k="customText" rows="3">' + esc(s.customText) + "</textarea>" : "") +
        '<label class="hv-row"><div><b>Не отправлять ночью</b><small>' + s.nightFrom + ":00–" + s.nightTo + ":00 → уйдёт утром</small></div><input type=\"checkbox\" class=\"hv-sw\" data-k=\"nightHold\"" + (s.nightHold ? " checked" : "") + "></label>" +
        '<label class="hv-row"><div><b>Повторов в сутки</b><small>Отправлено сегодня: ' + (st.daily.date === today() ? st.daily.count : 0) + '</small></div><input type="number" min="1" max="500" data-k="dailyLimit" value="' + s.dailyLimit + '"></label></div>' +
        '<div class="hv-sec">Как это работает на iPhone</div><div class="hv-card"><p class="hv-note">iPhone не даёт сайтам работать в фоне, поэтому повтор отправляется, пока Hivo WA открыт. Если срок прошёл, пока он был закрыт, повтор уйдёт при следующем открытии, но не позже чем через 3 суток после срока.</p></div>';
    } else if (tab === "waiting") {
      body = waiting.length
        ? '<p class="hv-hint">Клиент пока не ответил на ваше первое сообщение.</p><div class="hv-card">' +
          waiting
            .map(function (w) {
              var soon = w.due - Date.now() < 3600000;
              return '<div class="hv-item"><div class="hv-top"><b>' + esc(w.name) + '</b><span class="' + (soon ? "soon" : "due") + '">' + dueText(w) + "</span></div>" +
                '<div class="hv-prev">Вы, ' + when(w.sentAt) + ": " + esc(w.preview) + "</div>" +
                '<div class="hv-acts"><button data-act="now" data-id="' + esc(w.chatId) + '">Повторить сейчас</button><button class="mute" data-act="cancel" data-id="' + esc(w.chatId) + '">Не повторять</button></div></div>';
            })
            .join("") +
          "</div>"
        : '<p class="hv-empty">' + (s.enabled ? "Сейчас никто не ждёт повтора." : "Авто-повтор выключен.") + "</p>";
    } else {
      body = st.journal.length
        ? '<div class="hv-card">' +
          st.journal
            .slice(0, 100)
            .map(function (j) {
              var r = RESULT[j.result] || [j.result, "mute"];
              return '<div class="hv-item"><div class="hv-top"><b>' + esc(j.name) + '</b><span class="hv-time">' + when(j.ts) + "</span></div>" +
                '<div class="hv-res ' + r[1] + '">' + r[0] + (j.manual ? " (вручную)" : "") + (j.reason ? ": " + esc(j.reason) : "") + "</div>" +
                (j.preview ? '<div class="hv-prev">' + esc(j.preview) + "</div>" : "") + "</div>";
            })
            .join("") +
          "</div>"
        : '<p class="hv-empty">Журнал пуст.</p>';
    }
    panel.innerHTML = head + '<div class="hv-body">' + body + "</div>";
  }
  function onPanelClick(e) {
    var t = e.target.closest("[data-tab],[data-act]");
    if (!t) return;
    if (t.dataset.tab) {
      tab = t.dataset.tab;
      return render();
    }
    var act = t.dataset.act;
    if (act === "close") return open(false);
    var w = waiting.find(function (x) {
      return x.chatId === t.dataset.id;
    });
    if (act === "cancel") cancel(t.dataset.id);
    if (act === "now" && w) {
      t.disabled = true;
      fire(w, true).then(render);
    }
  }
  function onPanelChange(e) {
    var k = e.target.dataset.k;
    if (!k) return;
    var s = st.settings;
    if (k === "enabled") setEnabled(e.target.checked);
    else if (k === "nightHold") s.nightHold = e.target.checked;
    else if (k === "delayHours" || k === "dailyLimit") s[k] = Math.max(1, Math.min(500, Number(e.target.value) || s[k]));
    else s[k] = e.target.value;
    save();
    scan({ dry: true });
  }

  // Плашка в открытом чате, который ждёт повтора.
  function renderChatBar(main) {
    var old = document.querySelector(".hv-chatbar");
    var C = collections();
    var active = C && C.Chat.getModelsArray().find(function (c) {
      return c.active;
    });
    var w = active && waiting.find(function (x) {
      return x.chatId === active.id._serialized;
    });
    if (!main || !w) {
      if (old) old.remove();
      return;
    }
    var footer = main.querySelector("footer");
    if (!footer) return;
    var html = '<div class="hv-cb-t">' + ICON_REP + "Авто-повтор " + dueText(w) + '</div><div class="hv-cb-s">Если клиент не ответит, это сообщение уйдёт ещё раз.</div><div class="hv-acts"><button data-act="now">Повторить сейчас</button><button class="mute" data-act="cancel">Не повторять</button></div>';
    var bar = old && old.parentElement === footer.parentElement ? old : null;
    if (!bar) {
      if (old) old.remove();
      bar = document.createElement("div");
      bar.className = "hv-chatbar";
      bar.addEventListener("click", function (e) {
        var b = e.target.closest("[data-act]");
        if (!b) return;
        var cur = waiting.find(function (x) {
          return x.chatId === bar.dataset.id;
        });
        if (b.dataset.act === "cancel") cancel(bar.dataset.id);
        if (b.dataset.act === "now" && cur) fire(cur, true).then(render);
        setTimeout(markLayout, 50);
      });
      footer.parentElement.insertBefore(bar, footer);
    }
    bar.dataset.id = w.chatId;
    if (bar.dataset.html !== html) {
      bar.innerHTML = html;
      bar.dataset.html = html;
    }
  }

  // ---------- запуск ----------
  var layoutQueued = false;
  function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    requestAnimationFrame(function () {
      layoutQueued = false;
      markLayout();
    });
  }
  function start() {
    ensureUi();
    render();
    new MutationObserver(queueLayout).observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", queueLayout);
    markLayout();
    // первая проверка — когда WhatsApp загрузил чаты; дальше раз в минуту и при каждом открытии
    var tries = 0;
    var wait = setInterval(function () {
      tries++;
      var C = collections();
      if ((C && C.Chat.getModelsArray().length) || tries > 120) {
        clearInterval(wait);
        setTimeout(scan, 4000);
      }
    }, 1000);
    setInterval(scan, 60000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") setTimeout(scan, 3000);
    });
  }
  window.__hvRepeat = { scan: scan, state: function () { return st; }, waiting: function () { return waiting; } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
