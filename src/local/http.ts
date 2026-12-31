import type { IncomingMessage, ServerResponse } from "node:http";

export class LocalError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
  ) {
    super(message);
  }
}

export function localUrl(request: IncomingMessage): URL {
  const host = request.headers.host ?? "";
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) throw new LocalError("仅允许本机访问", 403);
  const origin = request.headers.origin;
  if (origin && origin !== "http://" + host) throw new LocalError("不允许跨站请求", 403);
  return new URL(request.url ?? "/", "http://" + host);
}

export function json(response: ServerResponse, status: number, data: unknown): void {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(data));
}
export async function body(request: IncomingMessage, maxBytes = 16_384): Promise<Record<string, unknown>> {
  if (!request.headers["content-type"]?.startsWith("application/json")) throw new LocalError("请求必须是 JSON", 415);
  request.setEncoding("utf8");
  let text = "";
  for await (const chunk of request) {
    text += String(chunk);
    if (Buffer.byteLength(text) > maxBytes) throw new LocalError("请求过大", 413);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new LocalError("JSON 格式错误");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new LocalError("请求内容无效");
  return parsed as Record<string, unknown>;
}
