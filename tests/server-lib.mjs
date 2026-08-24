import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";

const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".webp": "image/webp",
  ".xml": "application/xml; charset=utf-8"
};

export function startStaticServer({ root = resolve("public"), port = 4173 } = {}) {
  const base = resolve(root);
  if (!existsSync(base)) throw new Error("Static root missing: " + base);
  const server = createServer((request, response) => {
    if (!request.url || !["GET", "HEAD"].includes(request.method || "")) {
      response.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ ok: false, error: "method_not_allowed" }));
      return;
    }
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    const normalized = normalize(pathname).replace(/^([/\\])+/, "");
    let candidate = resolve(join(base, normalized));
    if (candidate !== base && !candidate.startsWith(base + sep)) {
      response.writeHead(403).end();
      return;
    }
    if (existsSync(candidate) && statSync(candidate).isDirectory()) candidate = join(candidate, "index.html");
    if (!existsSync(candidate) || !statSync(candidate).isFile()) {
      const notFound = join(base, "404.html");
      response.writeHead(404, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      if (request.method === "HEAD") response.end();
      else createReadStream(notFound).pipe(response);
      return;
    }
    const headers = {
      "Content-Type": TYPES[extname(candidate).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    };
    response.writeHead(200, headers);
    if (request.method === "HEAD") response.end();
    else createReadStream(candidate).pipe(response);
  });
  return new Promise((resolveReady, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolveReady(server));
  });
}
