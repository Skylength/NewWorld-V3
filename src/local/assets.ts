import { readFile } from "node:fs/promises";
import type { ServerResponse } from "node:http";

const types: Record<string, string> = {
  "index.html": "text/html",
  "app.js": "text/javascript",
  "style.css": "text/css",
};

export async function serveAsset(
  pathname: string,
  response: ServerResponse,
  root: URL,
  scripts: readonly string[] = [],
) {
  const name = pathname === "/" ? "index.html" : pathname.slice(1);
  const type = Object.hasOwn(types, name) ? types[name] : scripts.includes(name) ? "text/javascript" : undefined;
  if (!type) return false;
  const content = await readFile(new URL(name, root));
  response.writeHead(200, {
    "Content-Type": type + "; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
  });
  response.end(content);
  return true;
}
