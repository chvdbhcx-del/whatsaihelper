import { test } from "node:test";
import assert from "node:assert/strict";
import { relayRequest } from "../src/relay.js";
import { allowedHost, requestHeaders, responseHeaders, rewriteCookie, rewriteHtml, rewriteUrlString, upstreamUrl } from "../src/rewrite.js";

const O = "https://hivowa.example.workers.dev";

test("адреса: страница, медиа, служебные пути", () => {
  assert.equal(upstreamUrl(new URL(`${O}/`)), "https://web.whatsapp.com/");
  assert.equal(upstreamUrl(new URL(`${O}/ws/chat?x=1`)), "https://web.whatsapp.com/ws/chat?x=1");
  assert.equal(upstreamUrl(new URL(`${O}/_hv/p/mmg.whatsapp.net/v/t62/abc?e=1`)), "https://mmg.whatsapp.net/v/t62/abc?e=1");
  assert.equal(upstreamUrl(new URL(`${O}/_hv/p/evil.com/x`)), null);
  assert.equal(upstreamUrl(new URL(`${O}/_hv/p/whatsapp.net.evil.com/x`)), null);
  assert.equal(upstreamUrl(new URL(`${O}/_hv/login`)), null);
  assert.ok(allowedHost("media-ams4-1.cdn.whatsapp.net"));
  assert.ok(!allowedHost("whatsapp.net@evil.com"));
});

test("переписывание адресов в тексте", () => {
  const s = rewriteUrlString('a="https://web.whatsapp.com/x" b="wss://web.whatsapp.com/ws/chat" c="https://static.whatsapp.net/rsrc.php/v4/y.js" d="https:\\/\\/static.whatsapp.net\\/a"', O);
  assert.match(s, /https:\/\/hivowa\.example\.workers\.dev\/x/);
  assert.match(s, /wss:\/\/hivowa\.example\.workers\.dev\/ws\/chat/);
  assert.match(s, /https:\/\/hivowa\.example\.workers\.dev\/_hv\/p\/static\.whatsapp\.net\/rsrc\.php/);
  assert.match(s, /https:\\\/\\\/hivowa\.example\.workers\.dev\\\/_hv\\\/p\\\/static\.whatsapp\.net\\\/a/);
});

test("HTML: наши скрипты первыми, без CSP-атрибутов integrity и чужого manifest", () => {
  const html = '<html><head><meta name="viewport" content="width=1000"><link rel="manifest" href="/manifest.json"><script src="https://static.whatsapp.net/a.js" integrity="sha256-x"></script></head><body></body></html>';
  const out = rewriteHtml(html, O);
  assert.ok(out.indexOf("/_hv/a/boot.js") < out.indexOf("/_hv/p/static.whatsapp.net/a.js"));
  assert.ok(!out.includes("integrity="));
  assert.ok(!out.includes("width=1000"));
  assert.ok(!out.includes("/manifest.json"));
  assert.ok(out.includes("/_hv/a/manifest.webmanifest"));
  assert.ok(out.includes("/_hv/a/shared/templates.js") && out.includes("/_hv/a/shared/labels.js"));
});

test("заголовки ответа: без CSP и X-Frame-Options, куки без домена", () => {
  const h = new Headers({ "content-security-policy": "x", "x-frame-options": "DENY", "content-type": "text/html", location: "https://web.whatsapp.com/a" });
  h.append("set-cookie", "wa_lang=ru; Domain=.whatsapp.com; Path=/; SameSite=None; Secure");
  const out = responseHeaders(h, O);
  assert.equal(out.get("content-security-policy"), null);
  assert.equal(out.get("x-frame-options"), null);
  assert.equal(out.get("location"), `${O}/a`);
  assert.equal(out.get("set-cookie"), "wa_lang=ru; Path=/; SameSite=Lax; Secure");
  assert.equal(rewriteCookie("a=1; domain=web.whatsapp.com"), "a=1");
});

test("заголовки запроса: Origin WhatsApp, Safari на Mac, без нашей куки", () => {
  const h = new Headers({ origin: O, cookie: "hv=1.abc; wa_lang=ru", "cf-connecting-ip": "1.2.3.4", "user-agent": "iPhone" });
  const out = requestHeaders(h, "https://web.whatsapp.com/ws/chat");
  assert.equal(out.get("origin"), "https://web.whatsapp.com");
  assert.match(out.get("user-agent"), /Macintosh/);
  assert.equal(out.get("cookie"), "wa_lang=ru");
  assert.equal(out.get("cf-connecting-ip"), null);
  assert.equal(requestHeaders(h, "https://mmg.whatsapp.net/x").get("cookie"), null);
});

test("метка аккаунта у воркеров не уходит в WhatsApp", () => {
  assert.equal(upstreamUrl(new URL(`${O}/worker.js?v=2&hvacc=a1`)), "https://web.whatsapp.com/worker.js?v=2");
});

test("ИИ через Worker: только https, только нужные заголовки", () => {
  const ok = relayRequest({ url: "https://api.openai.com/v1/chat/completions", headers: { authorization: "Bearer k", cookie: "hv=1", "x-api-key": "a" }, body: { a: 1 } }, "hivowa.example.workers.dev");
  assert.equal(ok.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(ok.init.method, "POST");
  assert.equal(ok.init.headers.get("authorization"), "Bearer k");
  assert.equal(ok.init.headers.get("cookie"), null);
  assert.equal(ok.init.body, '{"a":1}');
  assert.equal(relayRequest({ url: "https://api.openai.com/v1/models", method: "GET" }, "x").init.body, undefined);
  assert.ok(relayRequest({ url: "http://api.openai.com/v1" }, "x").error);
  assert.ok(relayRequest({ url: "https://hivowa.example.workers.dev/_hv/logout" }, "hivowa.example.workers.dev").error);
  assert.ok(relayRequest({ url: "https://web.whatsapp.com/" }, "x").error);
  assert.ok(relayRequest({ url: "https://u:p@api.openai.com/" }, "x").error);
  assert.ok(relayRequest(null, "x").error);
});

test("без пароля: запросы к ИИ только к известным сервисам", () => {
  assert.ok(relayRequest({ url: "https://api.openai.com/v1/chat/completions" }, "x", true).url);
  assert.ok(relayRequest({ url: "https://example.com/" }, "x", true).error);
  assert.ok(relayRequest({ url: "https://example.com/" }, "x", false).url);
});
