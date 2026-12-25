// Can WhatsApp Web make calls in this browser? Asks a running browser over its debugging port what
// WhatsApp itself checks before it shows a working call button (WAWebVoipGatingUtils): SharedArrayBuffer,
// Atomics, RTCPeerConnection and wasm exceptions. No sign-in is needed.
//   node calls-probe.mjs <port> <label>
const [port, label] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();

async function wa() {
  for (let i = 0; i < 60; i++) {
    try {
      const t = (await list()).find((x) => x.type === "page" && x.url.startsWith("https://web.whatsapp.com"));
      if (t) return t;
    } catch {}
    await sleep(1500);
  }
  throw new Error("no WhatsApp page");
}
async function connect(t) {
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let n = 0;
  const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
  return (expression) => new Promise((ok) => {
    const id = ++n;
    wait.set(id, (d) => ok(d.result?.exceptionDetails?.exception?.description || d.result?.result?.value));
    ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
  });
}
const CHECK = `(async () => {
  const r = await fetch('/', { credentials: 'omit' });
  const st = async (n) => { try { return (await navigator.permissions.query({ name: n })).state; } catch (e) { return String(e); } };
  return {
    ua: navigator.userAgent, isolated: self.crossOriginIsolated, sharedArrayBuffer: typeof SharedArrayBuffer,
    atomics: typeof Atomics, rtc: typeof RTCPeerConnection, webTransport: typeof WebTransport,
    wasmExceptions: WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,13,3,1,0,0,10,7,1,5,0,6,64,11,11])),
    mic: await st('microphone'), camera: await st('camera'),
    coop: r.headers.get('cross-origin-opener-policy'), coep: r.headers.get('cross-origin-embedder-policy'),
    dip: r.headers.get('document-isolation-policy'),
  };
})()`;
const t = await wa();
await sleep(8000);
const run = await connect(t);
console.log(`=== ${label}`);
console.log(JSON.stringify(await run(CHECK), null, 1));
// WhatsApp's own «open the call in a separate window» does exactly this
console.log("popout:", await run(`(() => { const w = window.open('https://web.whatsapp.com/call/popout', '', 'width=640,height=544,left=200,top=200'); window.__pop = w; return w ? 'window' : 'null'; })()`));
await sleep(6000);
console.log("popout document:", await run(`(() => { try { return window.__pop ? String(!!window.__pop.document.body) + ' ' + window.__pop.location.href : 'none'; } catch (e) { return String(e); } })()`));
console.log("pages:", (await list()).filter((x) => x.type === "page").map((x) => x.url).join(" | "));
process.exit(0);
