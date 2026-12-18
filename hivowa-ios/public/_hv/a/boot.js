// Hivo WA для iPhone: подмена адресов и браузера. Выполняется первым на странице и в начале
// каждого воркера WhatsApp (worker.js дописывает этот файл в начало скрипта воркера).
//  - web.whatsapp.com → наш адрес (там Worker на Cloudflare проксирует в WhatsApp);
//  - запросы к медиа и прочим хостам WhatsApp идут через /_hv/p/<хост>/…;
//  - WhatsApp видит обычный Safari на Mac (на iPhone он иначе отправляет скачивать приложение).
(function () {
  var g = typeof self !== "undefined" ? self : window;
  if (g.__hvPatched) return;
  g.__hvPatched = true;
  var HOST = g.location.host;
  var WA = /(^|\.)(whatsapp\.net|whatsapp\.com|fbcdn\.net)$/i;
  var UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";

  function map(u) {
    try {
      var url = new URL(String(u), g.location.href);
      if (url.host === HOST) return null;
      var ws = url.protocol === "wss:" || url.protocol === "ws:";
      if (url.hostname === "web.whatsapp.com") return (ws ? "wss://" : "https://") + HOST + url.pathname + url.search;
      if (WA.test(url.hostname)) return (ws ? "wss://" : "https://") + HOST + "/_hv/p/" + url.host + url.pathname + url.search;
    } catch (e) {}
    return null;
  }
  g.__hvMap = map;

  // ---- браузер ----
  function fake(proto, name, value) {
    try {
      Object.defineProperty(proto, name, { get: function () { return value; }, configurable: true });
    } catch (e) {}
  }
  var nav = g.Navigator ? g.Navigator.prototype : g.WorkerNavigator ? g.WorkerNavigator.prototype : null;
  if (nav) {
    fake(nav, "userAgent", UA);
    fake(nav, "appVersion", UA.slice(8));
    fake(nav, "platform", "MacIntel");
    fake(nav, "vendor", "Apple Computer, Inc.");
    if (g.Navigator) fake(nav, "maxTouchPoints", 0);
  }

  // ---- сеть ----
  if (g.fetch) {
    var origFetch = g.fetch;
    g.fetch = function (input, init) {
      var isReq = typeof Request !== "undefined" && input instanceof Request;
      var m = map(isReq ? input.url : input);
      if (m) input = isReq ? new Request(m, input) : m;
      return origFetch.call(this, input, init);
    };
  }
  if (g.XMLHttpRequest) {
    var origOpen = g.XMLHttpRequest.prototype.open;
    g.XMLHttpRequest.prototype.open = function (method, url) {
      var args = Array.prototype.slice.call(arguments);
      var m = map(url);
      if (m) args[1] = m;
      return origOpen.apply(this, args);
    };
  }
  function wrapCtor(name) {
    var Orig = g[name];
    if (!Orig) return;
    var Wrapped = function (url, opts) {
      var m = map(url);
      return opts === undefined ? new Orig(m || url) : new Orig(m || url, opts);
    };
    Wrapped.prototype = Orig.prototype;
    for (var k of ["CONNECTING", "OPEN", "CLOSING", "CLOSED"]) if (k in Orig) Wrapped[k] = Orig[k];
    g[name] = Wrapped;
  }
  wrapCtor("WebSocket");
  wrapCtor("EventSource");
  wrapCtor("Worker");
  wrapCtor("SharedWorker");
  if (g.navigator && g.navigator.sendBeacon) {
    var beacon = g.navigator.sendBeacon.bind(g.navigator);
    g.navigator.sendBeacon = function (url, data) {
      return beacon(map(url) || url, data);
    };
  }
  if (g.navigator && g.navigator.serviceWorker && g.navigator.serviceWorker.register) {
    var sw = g.navigator.serviceWorker;
    var reg = sw.register.bind(sw);
    sw.register = function (url, opts) {
      return reg(map(url) || url, opts);
    };
  }
})();
