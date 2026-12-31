import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { atomicWrite } from "../local/snapshot.js";
import { LocalError } from "../local/http.js";
import { director, player } from "./setting.js";
import { author, heroOf, homeOf, publicPeople, sitesOf, slots, thingsOf } from "./stories.js";
import { interest } from "./events.js";
import {
  at,
  newScene,
  newWorld,
  present,
  type Choice,
  type Action,
  type Entry,
  type Scene,
  type Step,
} from "./world.js";
import type { Decision } from "./agent.js";

export interface Attempt {
  id: string;
  model: string;
  command: string;
  started: string;
  status: "running" | "completed" | "failed" | "cancelled" | "paused";
  decisions: Decision[];
  firstMs: number | null;
  durationMs: number;
  error: string | null;
}

export interface Frame {
  choice: Choice;
  who?: string;
  actorId?: string;
  time?: number;
  read?: number[];
  replyOnly?: boolean;
}

export interface Version extends Step {
  action: Action;
  runId: string;
  decisions?: Frame[];
  cost?: { requests: number; worldRequests: number; authorRequests?: number; durationMs: number };
  variant?: "edited" | "adjusted" | "interjected" | "rephrased";
}

export interface Game {
  format: "inn-1" | "world-1";
  id: string;
  title?: string;
  revision: number;
  past: Entry[];
  base: Scene;
  choices: Version[];
  selected: number;
  runs: Attempt[];
}

export function current(game: Game): Scene {
  return game.choices[game.selected]?.scene ?? game.base;
}

// Early inn-1 saves recorded choices without their author. Bind a line to
// its original speaker before replay, never to whoever the new scheduler picks.
function upgradeFrames(v: Version) {
  const old = v as unknown as { decisions?: Choice[]; recalled?: number[] };
  if (!old.recalled || !old.decisions) return;
  const lines = v.events.filter(e => e.by && e.by !== player);
  let cursor = 0;
  v.decisions = old.decisions.map((choice, i) => {
    const frame: Frame = { choice };
    if (i === 0 && old.recalled?.length) frame.read = old.recalled;
    if (!choice.text) return frame;
    const line = lines[cursor++];
    if (!line || line.text !== choice.text) return frame;
    frame.who = line.by;
    frame.time = line.time;
    // A reply addressed back to the caller used to end the exchange.
    if ("to" in choice && choice.to && lines[cursor]?.time !== line.time) frame.replyOnly = true;
    return frame;
  });
  delete old.recalled;
}

function validScene(scene: Scene, base: Scene): boolean {
  if (
    !scene ||
    !Array.isArray(scene.people) ||
    !Number.isSafeInteger(scene.time) ||
    scene.time < 0 ||
    (scene.until !== null && (!Number.isSafeInteger(scene.until) || scene.until < scene.time)) ||
    !Array.isArray(scene.queue) ||
    (scene.until === null && (scene.away || scene.queue.length))
  )
    return false;
  const rp = scene.rp;
  const player = heroOf(scene);
  const names = scene.people.map(p => p.name);
  const enabled = !!base.director;
  const isPlace = (s: string) => sitesOf(base).includes(s);
  const holder = (s: string | undefined) => !!s && (names.includes(s) || s === player || (!!rp && isPlace(s)));
  if (scene.book) {
    if (
      !rp ||
      !base.book ||
      !Array.isArray(scene.reserved) ||
      slots(scene) < 0 ||
      new Set([...names, player]).size !== names.length + 1
    )
      return false;
    const ids = [...scene.people, ...scene.reserved].map(p => p.id);
    if (
      ids.some(id => !id) ||
      new Set(ids).size !== ids.length ||
      scene.people.some(p => !Array.isArray(p.contacts)) ||
      scene.reserved.some(c => !c.source || (c.place && !isPlace(c.place)))
    )
      return false;
    if (Object.keys(rp.goods).length !== thingsOf(base).length || thingsOf(base).some(item => !holder(rp.goods[item])))
      return false;
  } else {
    const original = newScene(base.people.length).people;
    if (
      names.length !== original.length ||
      original.some((p, i) => p.name !== names[i]) ||
      !holder(scene.key) ||
      (rp && !Object.values(rp.goods).every(holder))
    )
      return false;
  }
  if (
    rp &&
    (!isPlace(rp.place) ||
      (rp.destination && (!scene.away || !isPlace(rp.destination) || rp.destination === rp.place)) ||
      !Number.isSafeInteger(rp.next))
  )
    return false;
  const d = scene.director;
  for (const mind of d ? [...scene.people, d] : scene.people) {
    if (mind.watch) interest(scene, mind.watch);
  }
  if (
    !!d !== enabled ||
    (d &&
      (typeof d.journal !== "string" ||
        typeof d.condition !== "string" ||
        (d.wake && (!Number.isSafeInteger(d.wake.at) || d.wake.at < scene.time || typeof d.wake.reason !== "string"))))
  )
    return false;
  return (
    scene.people.every(
      p =>
        typeof p.journal === "string" &&
        (!p.place || isPlace(p.place)) &&
        (!p.walk || (isPlace(p.walk.to) && Number.isSafeInteger(p.walk.at) && p.walk.at >= scene.time)) &&
        (!p.wake || (Number.isSafeInteger(p.wake.at) && p.wake.at >= scene.time)),
    ) &&
    scene.queue.every(q => {
      if (q.who === author) return !!scene.book && !!q.casting && isPlace(q.casting.place);
      const world = q.who === director;
      const nearby = present(scene, world ? (q.place ?? homeOf(scene)) : at(scene, q.who));
      return (
        (world ? enabled : names.includes(q.who) && nearby.includes(q.who)) &&
        (!q.from || nearby.includes(q.from)) &&
        (!q.observer || nearby.includes(q.observer))
      );
    })
  );
}

export class InnStore {
  private readonly index: string;
  private readonly suffix: string;
  constructor(
    private readonly directory: string,
    private readonly product = false,
  ) {
    mkdirSync(directory, { recursive: true });
    this.index = join(directory, product ? "world-current.json" : "inn-current.json");
    this.suffix = product ? ".world.json" : ".inn.json";
  }

  private file(id: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new LocalError("存档编号错误");
    return join(this.directory, id + this.suffix);
  }

  open(): Game {
    if (existsSync(this.index)) return this.load(JSON.parse(readFileSync(this.index, "utf8")).id);
    // The product starts on a chooser. No story or index is written until the player chooses.
    if (this.product)
      return {
        format: "world-1",
        id: "welcome",
        revision: 0,
        past: [],
        base: newWorld({ script: "cultivation" }, true),
        choices: [],
        selected: -1,
        runs: [],
      };
    return this.create(3, true);
  }

  create(count: number, enabled: boolean): Game {
    if (this.product) throw new LocalError("请从玩家剧本开局");
    const game: Game = {
      format: "inn-1",
      id: randomUUID(),
      revision: 0,
      past: [],
      base: newScene(count, enabled),
      choices: [],
      selected: -1,
      runs: [],
    };
    this.save(game);
    this.select(game);
    return game;
  }

  startStory(data: Record<string, unknown>) {
    const base = newWorld(data, this.product);
    const game: Game = {
      format: this.product ? "world-1" : "inn-1",
      id: randomUUID(),
      revision: 0,
      title: base.book!.title,
      past: [],
      base,
      choices: [],
      selected: -1,
      runs: [],
    };
    this.save(game);
    this.select(game);
    return game;
  }

  save(game: Game) {
    // Setting edits start a new base. Siblings always share one immutable book.
    const stored = game.base.book
      ? { ...game, choices: game.choices.map(v => ({ ...v, scene: { ...v.scene, book: undefined } })) }
      : game;
    atomicWrite(this.file(game.id), stored);
  }
  select(game: Game) {
    atomicWrite(this.index, { id: game.id });
  }

  load(id: string): Game {
    const file = this.file(id);
    if (!existsSync(file)) throw new LocalError("找不到这个存档", 404);
    const game: Game = JSON.parse(readFileSync(file, "utf8"));
    if (game.base.book) for (const v of game.choices) v.scene.book = game.base.book;
    if (
      game.format !== (this.product ? "world-1" : "inn-1") ||
      (this.product && (!game.base.book || game.base.book.script === "inn")) ||
      game.id !== id ||
      !Number.isSafeInteger(game.revision) ||
      !Array.isArray(game.runs) ||
      !Array.isArray(game.past) ||
      !Array.isArray(game.choices) ||
      (game.choices.length ? !game.choices[game.selected] : game.selected !== -1) ||
      !validScene(game.base, game.base) ||
      game.choices.some(v => !validScene(v.scene, game.base) || !Array.isArray(v.events))
    ) {
      throw new LocalError("存档不完整，已保留原文件");
    }
    for (const v of game.choices) upgradeFrames(v);
    return game;
  }

  list() {
    return readdirSync(this.directory)
      .filter(f => f.endsWith(this.suffix))
      .flatMap(f => {
        try {
          const id = f.slice(0, -this.suffix.length);
          const game = this.load(id);
          const scene = current(game);
          const place = scene.rp
            ? scene.away
              ? scene.rp.destination
                ? "途中"
                : scene.book
                  ? "独处"
                  : "楼上客房"
              : scene.rp.place
            : undefined;
          return [
            {
              id,
              title: game.title,
              script: scene.book?.title,
              count: publicPeople(scene).length,
              place,
              paused: scene.until !== null,
              director: !!scene.director,
              time: scene.time,
              updatedAt: statSync(this.file(id)).mtimeMs,
            },
          ];
        } catch {
          return [];
        }
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }
}
