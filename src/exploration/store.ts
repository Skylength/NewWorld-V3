import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { atomicWrite } from "../local/snapshot.js";
import type { ExplorationSave } from "./types.js";

export { replaceSnapshot } from "../local/snapshot.js";

/** Local single-process store: replace one complete snapshot, never partial world patches. */
export class ExplorationStore {
  readonly directory: string;
  constructor(directory: string) {
    this.directory = resolve(directory);
    mkdirSync(this.directory, { recursive: true });
  }
  private file(id: string): string {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new Error("无效存档 ID");
    return join(this.directory, id + ".json");
  }
  save(save: ExplorationSave): void { atomicWrite(this.file(save.world.id), save); }
  select(id: string): void { this.file(id); atomicWrite(join(this.directory, "current.json"), { id }); }
  currentId(): string | null {
    const file = join(this.directory, "current.json");
    if (!existsSync(file)) return null;
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!parsed || typeof parsed !== "object" || !("id" in parsed) || typeof parsed.id !== "string") throw new Error("当前存档索引损坏，原文件已保留。");
    this.file(parsed.id);
    return parsed.id;
  }
  load(id: string): ExplorationSave {
    const raw: unknown = JSON.parse(readFileSync(this.file(id), "utf8"));
    if (!raw || typeof raw !== "object" || !("world" in raw) || !("runs" in raw)) throw new Error("存档格式无效");
    const save = raw as ExplorationSave;
    if (save.world?.schemaVersion !== 1 || save.world.id !== id || !Array.isArray(save.world.regions) || !Array.isArray(save.world.turns) || !Array.isArray(save.runs)) throw new Error("存档版本或身份不匹配");
    if (!save.world.regions.some(r => r.id === save.world.playerLocationId)) throw new Error("存档当前位置不存在");
    return save;
  }
  list(): { id: string; title: string; revision: number; updatedAt: string }[] {
    return readdirSync(this.directory).filter(name => name.endsWith(".json") && name !== "current.json").flatMap(name => {
      const id = name.slice(0, -5);
      try {
        const save = this.load(id);
        return [{ id, title: save.world.title, revision: save.world.revision, updatedAt: statSync(this.file(id)).mtime.toISOString() }];
      } catch { return []; } // Corrupt saves are left untouched; they do not hide healthy saves.
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}
