import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";

const root = resolve("out");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".txt": "text/plain", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2" };
createServer(async (req, res) => {
  try {
    const path = resolve(root, "." + decodeURIComponent(new URL(req.url, "http://localhost").pathname));
    if (path !== root && !path.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    for (const candidate of [path, path + ".html", resolve(path, "index.html")]) {
      if (await stat(candidate).then(s => s.isFile()).catch(() => false)) {
        res.writeHead(200, { "Content-Type": types[extname(candidate)] || "application/octet-stream" });
        res.end(await readFile(candidate));
        return;
      }
    }
    res.writeHead(404).end();
  } catch {
    res.writeHead(400).end();
  }
}).listen(4173, "127.0.0.1");
