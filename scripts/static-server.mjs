// Plain static file server for dist/ (no Vary header, unlike `vite preview`, so the
// service worker offline path can be tested faithfully). Usage: node scripts/static-server.mjs [port] [dir] [base]
// Optional base (e.g. /plot-passport/): dist is served under that prefix and everything else is 404.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const port = Number(process.argv[2] ?? 4180);
const root = path.resolve(process.argv[3] ?? "dist");
const base = (process.argv[4] ?? "/").replace(/\/?$/, "/");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".tif": "image/tiff", ".png": "image/png" };
http
  .createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (!p.startsWith(base)) {
      res.writeHead(404).end("not found");
      return;
    }
    p = "/" + p.slice(base.length);
    if (p.endsWith("/")) p += "index.html";
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": types[path.extname(f)] ?? "application/octet-stream", "Cache-Control": "no-cache" });
    fs.createReadStream(f).pipe(res);
  })
  .listen(port, () => console.log(`serving ${root} on http://localhost:${port}`));
