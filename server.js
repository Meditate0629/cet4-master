/* Minimal static server with Range support (for audio seeking).
   Serves the parent "英语" folder so ../audio and ../01... library links work. */
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const ROOT = path.resolve(__dirname, "..");
const PORT = 4173;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".pdf": "application/pdf",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8"
};

http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
  } catch (e) {
    res.writeHead(400); res.end("Bad request"); return;
  }
  if (pathname === "/") pathname = "/CET4-MASTER/";
  let file = path.resolve(path.join(ROOT, pathname));
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end("Forbidden"); return; }

  fs.stat(file, (err, st) => {
    if (err) { res.writeHead(404); res.end("Not found"); return; }
    if (st.isDirectory()) {
      file = path.join(file, "index.html");
      try { st = fs.statSync(file); } catch (e) { res.writeHead(404); res.end("Not found"); return; }
    }
    const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
    const range = req.headers.range;
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      const start = m && m[1] ? parseInt(m[1], 10) : 0;
      const end = m && m[2] ? parseInt(m[2], 10) : st.size - 1;
      if (start >= st.size || end >= st.size || start > end) {
        res.writeHead(416, { "Content-Range": `bytes */${st.size}` }); res.end(); return;
      }
      res.writeHead(206, {
        "Content-Type": type,
        "Content-Range": `bytes ${start}-${end}/${st.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        "Cache-Control": "no-cache"
      });
      fs.createReadStream(file, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        "Content-Type": type,
        "Content-Length": st.size,
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-cache"
      });
      fs.createReadStream(file).pipe(res);
    }
  });
}).listen(PORT, "0.0.0.0", () => {
  const nets = os.networkInterfaces();
  const lan = Object.values(nets).flat().find((n) => n && n.family === "IPv4" && !n.internal);
  console.log("CET-4 MASTER running at:");
  console.log("  http://127.0.0.1:4173/CET4-MASTER/");
  if (lan) console.log("  http://" + lan.address + ":4173/CET4-MASTER/  (same Wi-Fi)");
  console.log("Close this window to stop.");
});
