import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const port = Number(process.env.PORT || 4173);
const root = new URL("../dist/", import.meta.url);
createServer(async (req, res) => {
  const path = req.url.split("?")[0].replace(/^\/between\//, "/");
  const file = path === "/" || path === "/index.html" ? "index.html" : path === "/social.png" ? "social.png" : null;
  if (file) {
    try {
      const body = await readFile(new URL(file, root));
      res.writeHead(200, {
        "Content-Type": file.endsWith(".html") ? "text/html; charset=utf-8" : "image/png",
        "Cache-Control": "no-store",
      });
      return res.end(body);
    } catch { /* No build yet. */ }
  }
  res.writeHead(404).end("Not found");
}).listen(port, "127.0.0.1", () => console.log(`Between → http://127.0.0.1:${port}/`));
