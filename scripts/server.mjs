import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const mime = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".html": "text/html",
  ".json": "application/json",
  ".etc": "application/octet-stream",
};
export async function serve(port = 0) {
  const csp = (await readFile("netlify.toml", "utf8")).match(/Content-Security-Policy = "(.+)"/)[1];
  const server = createServer(async (req, res) => {
    const path = req.url.split("?")[0];
    const file = resolve("public", "." + (path === "/" ? "/index.html" : path));
    try {
      if (!file.startsWith(resolve("public") + sep)) throw Error();
      const bytes = await readFile(file);
      res.writeHead(200, {
        "Content-Type": mime[extname(file)] || "application/octet-stream",
        "Content-Security-Policy": csp,
        "Cache-Control": "no-store",
      });
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = await serve(Number(process.argv[2] || 8080));
  console.log("Orbites · http://127.0.0.1:" + server.address().port + "/");
}
