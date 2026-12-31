import { createServer } from "node:http";
import { body, json, localUrl } from "../local/http.js";
import { ExplorationError, ExplorationService } from "./service.js";
import { serveExplorationAsset } from "./assets.js";

export function createExplorationServer(service: ExplorationService) {
  return createServer((request, response) => {
    void (async () => {
      const url = localUrl(request);
      if (request.method === "GET" && url.pathname === "/api/state") return json(response, 200, service.getView());
      if (request.method === "GET" && url.pathname === "/api/npcs") return json(response, 200, service.getNpcView());
      if (request.method === "GET" && url.pathname === "/api/saves") return json(response, 200, { saves: service.listSaves() });
      if (request.method === "GET" && url.pathname === "/api/export") {
        response.setHeader("Content-Disposition", 'attachment; filename="newworld-exploration.json"');
        return json(response, 200, service.exportSave());
      }
      if (request.method === "POST") {
        const payload = await body(request);
        if (url.pathname === "/api/npcs") {
          try { return json(response, 202, { runId: service.startNpcOperation(payload) }); }
          catch (error) { if (error instanceof ExplorationError) throw error; throw new ExplorationError(error instanceof Error ? error.message : "人物操作无效"); }
        }
        if (url.pathname === "/api/turn") {
          if (typeof payload.action !== "string") throw new ExplorationError("缺少行动文本");
          if (payload.mode !== undefined && payload.mode !== "interact" && payload.mode !== "explore") throw new ExplorationError("无效的行动模式");
          return json(response, 202, { runId: service.startTurn(payload.action, payload.mode ?? "interact", worldCommand(payload)) });
        }
        if (url.pathname === "/api/travel") {
          if (typeof payload.destinationId !== "string" || typeof payload.worldId !== "string" || typeof payload.baseRevision !== "number" || !Number.isSafeInteger(payload.baseRevision) || payload.baseRevision < 0) throw new ExplorationError("地图迁移需要有效的地点、世界与版本");
          return json(response, 202, { runId: service.startTravel(payload.destinationId, payload.worldId, payload.baseRevision, worldCommand(payload, true)?.commandId) });
        }
        if (url.pathname === "/api/cancel") return json(response, 200, { cancelled: service.cancel() });
        if (url.pathname === "/api/new") { service.newWorld(); return json(response, 200, service.getView()); }
        if (url.pathname === "/api/load") {
          if (typeof payload.worldId !== "string") throw new ExplorationError("缺少存档 ID");
          service.loadWorld(payload.worldId); return json(response, 200, service.getView());
        }
      }
      if (request.method === "GET" && await serveExplorationAsset(url.pathname, response)) return;
      json(response, 404, { error: "找不到该入口" });
    })().catch((error: unknown) => {
      json(response, error instanceof ExplorationError ? error.statusCode : 500, {
        error: error instanceof ExplorationError ? error.message : "本地服务无法完成请求，请检查服务日志与存档。",
      });
    });
  });
}

function worldCommand(payload: Record<string, unknown>, travel = false) {
  if (payload.commandId === undefined && (travel || (payload.worldId === undefined && payload.baseRevision === undefined))) return undefined;
  if (typeof payload.commandId !== "string" || !payload.commandId.trim() || payload.commandId.length > 80 || typeof payload.worldId !== "string" || !Number.isSafeInteger(payload.baseRevision) || Number(payload.baseRevision) < 0) throw new ExplorationError("命令需要commandId、worldId和baseRevision");
  return { commandId: payload.commandId, worldId: payload.worldId, baseRevision: payload.baseRevision as number };
}
