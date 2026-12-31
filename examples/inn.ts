import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { serveAsset } from "../src/local/assets.js";
import { InnService } from "../src/inn/service.js";
import { scripts } from "../src/inn/stories.js";
import { body, json, localUrl, LocalError } from "../src/local/http.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const { values } = parseArgs({
  options: {
    port: { type: "string" },
    data: { type: "string" },
    world: { type: "boolean", default: false },
  },
});
const product = values.world === true;
const port = Number(values.port ?? (product ? "4350" : "4351"));
const storage = values.data ?? (product ? "data/worlds" : "data/inn");
if (!Number.isSafeInteger(port) || port < 1 || port > 65535 || !storage.trim()) throw new Error("端口或目录无效");

const directory = new URL("../web/inn/", import.meta.url);
const inputModule = readFileSync(new URL("../src/inn/input.js", import.meta.url));
const service = new InnService(resolve(storage), product);
const server = createServer(async (req, res) => {
  try {
    const { pathname, searchParams } = localUrl(req);
    if (req.method === "GET") {
      if (pathname === "/input.js") {
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
        res.end(inputModule);
        return;
      }
      if (pathname === "/api/stories") return json(res, 200, scripts(product));
      if (pathname === "/api/models") return json(res, 200, service.modelSettings());
      if (pathname === "/api/creator") return json(res, 200, service.creator());
      if (pathname === "/api/state") return json(res, 200, service.view(searchParams.get("known")));
      if (pathname === "/api/review") return json(res, 200, service.review());
      if (pathname === "/api/saves") return json(res, 200, service.list());
      if (await serveAsset(pathname, res, directory, ["creator.js", "models.js"])) return;
    }
    if (req.method === "POST") {
      const data = await body(req, 128 * 1024);
      if (pathname === "/api/models") return json(res, 200, await service.updateModels(data));
      if (pathname === "/api/cancel")
        return json(res, 200, {
          cancelled: typeof data.id === "string" && service.cancel(data.id, data.keep === true),
        });
      if (pathname === "/api/act") {
        service.start(data);
        return json(res, 202, service.view());
      }
    }
    json(res, 404, { error: "没有这个入口" });
  } catch (error) {
    if (error instanceof LocalError) return json(res, error.statusCode, { error: error.message });
    json(res, 500, { error: "无法处理这次请求，请检查存档目录与服务。" });
  }
});
server.listen(port, "127.0.0.1", () => {
  console.log(
    `${product ? "NewWorld" : "开发客栈"} http://127.0.0.1:${port}/ · 模型${service.modelSettings().configured ? "已配置" : "待配置"}`,
  );
});
const stop = () => {
  service.cancel();
  server.close();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
