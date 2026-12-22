// Hivo WA для iPhone: скрипт внутри страницы WhatsApp Web (в каждом фрейме аккаунта).
//  - мобильная раскладка: одна колонка (список чатов или открытый чат) и кнопка «‹»;
//  - автоповтор для этого аккаунта: находит чаты, где ждут повтора, и отправляет повтор, когда срок
//    подошёл. Настройки, журнал и общий список «Ждут» — в оболочке (shell.js), она же вызывает
//    «Повторить сейчас» и «Не повторять». Что уже повторено в этом аккаунте, хранится в его
//    localStorage (у каждого аккаунта своё, см. boot.js).
//
// Автоповтор. Мы первыми написали новому клиенту, а он не ответил. Через заданное время
// (по умолчанию сутки) то же сообщение уходит в чат ещё раз, один раз. iPhone не даёт сайту
// работать в фоне, поэтому проверка идёт, пока Hivo WA открыт: просроченные повторы уходят
// при следующем открытии (если со срока прошло не больше 3 суток).
//
// Данные WhatsApp берутся из внутренних модулей WhatsApp Web (window.require), как в
// библиотеке whatsapp-web.js; если WhatsApp переименует модуль, сломается только повтор.
(function () {
  "use strict";
  var KEY = "hv.repeat.v2";
  var CATCH_UP = 3 * 86400000;
  var REAL = { chat: 1, image: 1, video: 1, ptt: 1, audio: 1, document: 1, sticker: 1, vcard: 1, location: 1, multi_vcard: 1 };
  var LABEL = { image: "Фото", video: "Видео", ptt: "Голосовое сообщение", audio: "Аудио", document: "Документ", sticker: "Стикер", vcard: "Контакт", location: "Геопозиция" };
  var ACC = window.__hvAccount || "default";

  function host() {
    try {
      return window.parent !== window && window.parent.__hvHost ? window.parent.__hvHost : null;
    } catch (e) {
      return null;
    }
  }
  var FALLBACK = { enabled: false, enabledAt: 0, delayHours: 24, mode: "same", customText: "", nightHold: false, nightFrom: 21, nightTo: 9, dailyLimit: 30 };
  function settings() {
    var h = host();
    return (h && h.settings()) || FALLBACK;
  }
  /** С какого момента повтор действует для этого аккаунта (0 — выключен). */
  function onAt() {
    var h = host();
    return h ? h.onAt(ACC) : 0;
  }

  // ---------- хранилище аккаунта ----------
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (s && typeof s === "object") {
        s.old = s.old || {};
        s.done = s.done || {};
        s.mine = s.mine || {};
        s.daily = s.daily || { date: "", count: 0 };
        return s;
      }
    } catch (e) {}
    return { old: {}, done: {}, mine: {}, daily: { date: "", count: 0 } };
  }
  var st = load();
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch (e) {}
  }
  function log(entry) {
    var h = host();
    if (h) h.log(ACC, entry);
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
    var s = settings();
    if (s.mode === "custom" && String(s.customText || "").trim()) return sendText(chat, s.customText.trim());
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
  var waiting = []; // [{chatId, name, preview, sentAt, due, chat, msg}]
  var busy = false;
  function publicList() {
    return waiting.map(function (w) {
      return { chatId: w.chatId, name: w.name, preview: w.preview, sentAt: w.sentAt, due: w.due };
    });
  }
  function report() {
    var h = host();
    if (h) h.report(ACC, { waiting: publicList(), checkedAt: Date.now() });
    renderChatBar(document.getElementById("main"));
  }
  async function scan(opts) {
    var C = collections();
    if (!C || busy) return false;
    busy = true;
    try {
      var s = settings();
      var start = onAt();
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
        if (!start) continue;
        if (sentAt < start) {
          st.old[cid] = 1; // переписка началась до включения повтора
          continue;
        }
        if (chat.msgs.msgLoadState && chat.msgs.msgLoadState.noEarlierMsgs === false) continue; // есть непрогруженная история
        if (st.done[cid]) continue;
        list.push({ chatId: cid, name: chatName(chat), preview: msgText(m), sentAt: sentAt, due: sentAt + s.delayHours * 3600000, chat: chat, msg: m });
      }
      list.sort(function (a, b) {
        return a.due - b.due;
      });
      waiting = list;
      if (start && !(opts && opts.dry)) {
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
        waiting = waiting.filter(function (x) {
          return !st.done[x.chatId];
        });
      }
      save();
      return true;
    } catch (e) {
      console.warn("[Hivo WA] repeat scan failed", e);
      return false;
    } finally {
      busy = false;
      report();
    }
  }

  async function fire(w, manual) {
    if (st.done[w.chatId]) return;
    // Ещё до отправки: второго повтора этому чату не будет, даже если WhatsApp вернёт ошибку
    // (сообщение могло уйти) или приложение закроют на середине.
    st.done[w.chatId] = { ts: Date.now(), result: "error" };
    if (st.daily.date !== today()) st.daily = { date: today(), count: 0 };
    st.daily.count++;
    save();
    try {
      var id = await resend(w.chat, w.msg);
      if (id) st.mine[id] = 1;
      st.done[w.chatId] = { ts: Date.now(), result: "sent" };
      log({ chatId: w.chatId, name: w.name, result: "sent", preview: w.preview, manual: !!manual });
    } catch (e) {
      log({ chatId: w.chatId, name: w.name, result: "error", reason: "проверьте чат вручную, ещё раз не отправится (" + String((e && e.message) || e).slice(0, 200) + ")", preview: w.preview });
    }
    waiting = waiting.filter(function (x) {
      return !st.done[x.chatId];
    });
    save();
  }
  async function repeatNow(chatId) {
    var w = waiting.find(function (x) {
      return x.chatId === chatId;
    });
    if (!w) return false;
    await fire(w, true);
    report();
    return true;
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
    save();
    report();
  }

  // ---------- мобильная раскладка ----------
  var lastOpen = null;
  function markLayout() {
    var side = document.getElementById("side");
    var main = document.getElementById("main");
    document.body.classList.toggle("hv-mobile", window.innerWidth < 760);
    document.body.classList.toggle("hv-chat", !!main);
    if (side) {
      var col = side;
      while (col.parentElement && col.parentElement.children.length < 2 && col.parentElement !== document.body) col = col.parentElement;
      var row = col.parentElement;
      if (row && row !== document.body) {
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
      }
    }
    if (main) addBackButton(main);
    renderChatBar(main);
    var open = !!main && !document.body.classList.contains("hv-force-list");
    if (open !== lastOpen) {
      lastOpen = open;
      var h = host();
      if (h && h.layout) h.layout(ACC, { chat: open });
    }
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

  // ---------- плашка в открытом чате, который ждёт повтора ----------
  var ICON_REP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></svg>';
  function left(ms) {
    var sec = Math.max(0, Math.floor(ms / 1000));
    if (sec < 60) return "меньше минуты";
    var h = Math.floor(sec / 3600), mi = Math.floor((sec % 3600) / 60);
    return h ? h + " ч " + mi + " мин" : mi + " мин";
  }
  function renderChatBar(main) {
    var old = document.querySelector(".hv-chatbar");
    var C = collections();
    var active = C && C.Chat.getModelsArray().find(function (c) {
      return c.active;
    });
    var w = active && waiting.find(function (x) {
      return x.chatId === active.id._serialized;
    });
    var footer = main && main.querySelector("footer");
    if (!w || !footer) {
      if (old) old.remove();
      return;
    }
    var ms = w.due - Date.now();
    var html = '<div class="hv-cb-t">' + ICON_REP + "Автоповтор " + (ms > 0 ? "через " + left(ms) : "при следующей проверке") +
      '</div><div class="hv-cb-s">Если клиент не ответит, это сообщение уйдёт ещё раз.</div><div class="hv-acts"><button data-act="now">Повторить сейчас</button><button class="mute" data-act="cancel">Не повторять</button></div>';
    var bar = old && old.parentElement === footer.parentElement ? old : null;
    if (!bar) {
      if (old) old.remove();
      bar = document.createElement("div");
      bar.className = "hv-chatbar";
      bar.addEventListener("click", function (e) {
        var b = e.target.closest("[data-act]");
        if (!b) return;
        if (b.dataset.act === "cancel") cancel(bar.dataset.id);
        if (b.dataset.act === "now") {
          b.disabled = true;
          repeatNow(bar.dataset.id);
        }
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
  // Экран входа WhatsApp (QR, вход по номеру) шире iPhone: только на нём уменьшаем страницу, чтобы
  // ничего не обрезалось (как экран входа в Hovi Space).
  function fitLogin() {
    var root = document.documentElement;
    var loggedIn = !!document.getElementById("side") || !!document.getElementById("pane-side");
    if (loggedIn) { if (root.style.zoom) root.style.zoom = ""; return; }
    root.style.zoom = "";
    var w = root.scrollWidth;
    if (w > window.innerWidth + 2) root.style.zoom = String(Math.max(0.6, (window.innerWidth / w) * 0.97));
  }
  function start() {
    setInterval(fitLogin, 700);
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
  // ---------- глаза и руки для автоответов, ночного автоответа и рассылки (их ведёт оболочка) ----------
  // Оболочка (ai.js, bcast.js) раз в несколько секунд спрашивает непрочитанные личные чаты и сама
  // решает, что ответить; здесь только чтение данных WhatsApp и отправка. Ничего не открывает на экране.
  var touchedAt = 0;
  ["touchstart", "keydown", "pointerdown"].forEach(function (ev) {
    window.addEventListener(ev, function (e) { if (e.isTrusted) touchedAt = Date.now(); }, { capture: true, passive: true });
  });
  var BOT_BODY = { image: "[фото]", video: "[видео]", document: "[файл]", ptt: "[голосовое сообщение]", audio: "[аудио]", sticker: "[стикер]", location: "[место на карте]", vcard: "[контакт]", multi_vcard: "[контакты]" };
  function botMsg(m) {
    var body = m.type === "chat" ? String(m.body || "") : String(m.caption || "");
    if (m.type !== "chat") body = (BOT_BODY[m.type] || "[вложение]") + (body ? " " + body : "");
    return { id: m.id._serialized, out: !!m.id.fromMe, text: body.slice(0, 2000), t: (m.t || 0) * 1000 };
  }
  function isMuted(chat) {
    try { var mu = chat.mute; return !!(mu && (mu.isMuted || (mu.expiration && mu.expiration !== 0))); } catch (e) { return false; }
  }
  function findChat(id) {
    var C = collections();
    if (!C) return null;
    return C.Chat.get ? C.Chat.get(id) : C.Chat.getModelsArray().find(function (c) { return c.id._serialized === id; });
  }
  /** Личные чаты, где последнее сообщение — от собеседника (непрочитанные или за последние 2 часа). */
  function botScan() {
    var C = collections();
    if (!C) return null;
    var now = Date.now(), out = [];
    C.Chat.getModelsArray().forEach(function (chat) {
      if (!chat.id || chat.archive || !isPersonal(chat) || out.length >= 30) return;
      var all = realMsgs(chat);
      var last = all[all.length - 1];
      if (!last || last.id.fromMe) return;
      if (!(chat.unreadCount > 0) && now - last.t * 1000 > 2 * 3600000) return;
      out.push({ id: chat.id._serialized, name: chatName(chat), muted: isMuted(chat), unread: chat.unreadCount || 0, msgs: all.slice(-20).map(botMsg) });
    });
    return { chats: out, touchedAt: touchedAt, hidden: document.hidden };
  }
  async function botSend(chatId, text) {
    var chat = findChat(chatId);
    if (!chat) throw new Error("чат не найден");
    var id = await sendText(chat, text);
    if (id) { st.mine[id] = 1; save(); }
    return id;
  }
  /** Рассылка: сообщение по номеру телефона. Чат с этим номером открывать на экране не нужно. */
  /** Фото и файлы рассылки: каждый уходит через подготовку вложений самого WhatsApp Web, текст — подпись первого.
   *  Чат на экране не открывается. Если первый ушёл, а следующий нет, это уже «проверить вручную». */
  async function sendFiles(chat, text, files) {
    var O = req("WAWebMediaOpaqueData"), P = req("WAWebPrepRawMedia");
    O = O && (O.createFromData ? O : O.default);
    if (!O || !P || !P.prepRawMedia) return { r: "failed", note: "WhatsApp Web изменился: вложения отсюда не отправить" };
    var gone = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i], prep;
      try {
        // файл создаётся здесь, в окне WhatsApp: чужой File его код не признаёт
        var file = new File([f.data], f.name, { type: f.mime });
        prep = P.prepRawMedia(await O.createFromData(file, f.mime), { asDocument: !f.media, isPtt: false });
        await prep.waitForPrep();
      } catch (e) {
        return { r: gone ? "unknown" : "failed", note: "файл «" + f.name + "» не подготовился: " + String((e && e.message) || e).slice(0, 120) };
      }
      var opts = { caption: i ? undefined : text, addEvenWhilePreparing: false };
      if (!f.media) opts.productMsgOptions = { filename: f.name, caption: i ? f.name : text, isCaptionByUser: !i };
      try {
        var res = await (prep.sendToChat.length === 1 ? prep.sendToChat({ chat: chat, options: opts }) : prep.sendToChat(chat, opts));
        if (res && res.messageSendResult && res.messageSendResult !== "OK") throw new Error("WhatsApp ответил " + res.messageSendResult);
        gone++;
      } catch (e) {
        return { r: "unknown", note: "файл «" + f.name + "»: " + String((e && e.message) || e).slice(0, 150) };
      }
    }
    return { r: "sent" };
  }
  async function botSendTo(phone, text, files) {
    var digits = String(phone).replace(/\D/g, "");
    if (digits.length < 8) return { r: "not_found", note: "неверный номер" };
    var Wid = req("WAWebWidFactory");
    var wid = Wid && Wid.createWid ? Wid.createWid(digits + "@c.us") : null;
    if (!wid) return { r: "failed", note: "WhatsApp Web изменился: нет модуля номеров" };
    var Q = req("WAWebQueryExistsJob");
    if (Q && (Q.queryWidExists || Q.queryExists)) {
      var ex = null;
      try { ex = Q.queryWidExists ? await Q.queryWidExists(wid) : await Q.queryExists(wid); }
      catch (e) { return { r: "failed", note: "не удалось проверить номер: " + String((e && e.message) || e).slice(0, 150) }; } // нет связи, а не «нет в WhatsApp»
      if (ex === null || ex === undefined || ex === false || (ex && ex.wid === undefined && ex.exists === false)) return { r: "not_found", note: "номера нет в WhatsApp" };
      if (ex && ex.wid) wid = ex.wid;
    }
    var F = req("WAWebFindChatAction");
    var chat = null;
    try {
      var res = F && F.findOrCreateLatestChat ? await F.findOrCreateLatestChat(wid) : null;
      chat = res && (res.chat || res);
    } catch (e) { chat = null; }
    if (!chat || !chat.id) return { r: "failed", note: "не удалось открыть чат" };
    if (files && files.length) return Object.assign(await sendFiles(chat, text, files), { chatId: chat.id._serialized });
    try {
      var id = await sendText(chat, text);
      return { r: id ? "sent" : "unknown", chatId: chat.id._serialized };
    } catch (e) {
      return { r: "unknown", note: String((e && e.message) || e).slice(0, 200) };
    }
  }
  window.__hvBot = {
    ready: function () { return !!collections(); },
    scan: botScan,
    send: botSend,
    sendTo: botSendTo,
  };

  window.__hvRepeat = {
    scan: scan,
    now: repeatNow,
    cancel: cancel,
    ready: function () {
      return !!collections();
    },
    waiting: publicList,
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
