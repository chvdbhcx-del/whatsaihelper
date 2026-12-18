// Макет для проверки без настоящего WhatsApp: "/" — оболочка (shell.html), а во фреймах (sec-fetch-dest: iframe)
// — макет WhatsApp Web (mock.html) с нашими boot.js/app.js. Запуск: node tools/serve.cjs [порт]
const http = require("http"), fs = require("fs"), path = require("path");
const PUB = path.join(__dirname, "..", "public");
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const port = Number(process.argv[2] || 8790);
http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let file;
  if (url.pathname.startsWith("/_hv/a/")) file = path.join(PUB, url.pathname);
  else if (url.pathname === "/") file = req.headers["sec-fetch-dest"] === "iframe" ? path.join(__dirname, "mock.html") : path.join(PUB, "_hv/a/shell.html");
  if (!file || !file.startsWith(PUB) && !file.startsWith(__dirname) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log("mock on http://localhost:" + port));
