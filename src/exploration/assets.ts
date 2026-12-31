import type { ServerResponse } from "node:http";
import { serveAsset } from "../local/assets.js";

const directory = new URL("../../web/exploration/", import.meta.url);
const scripts = ["debug-data.js", "prompt-diff.js", "npc-panel.js"];

export function serveExplorationAsset(pathname: string, response: ServerResponse) {
  return serveAsset(pathname, response, directory, scripts);
}
