import { performance } from "node:perf_hooks";
import { ModelProfiles } from "../agent/profiles.js";
import { LocalError } from "../local/http.js";
import { runCandidate, type Active } from "./runner.js";
import { bindInput } from "./input.js";
import { director, everyone, key, opening, setting, surroundings, walkMinutes, type Item } from "./setting.js";
import {
  author,
  cardSource,
  editStory,
  heroOf,
  maxCast,
  otherSite,
  publicPeople,
  sitesOf,
  slots,
  thingsOf,
  words,
} from "./stories.js";
import {
  adjustOwner,
  begin,
  condition,
  here,
  pending,
  possessions,
  present,
  type Action,
  type Entry,
  type Scene,
} from "./world.js";
import { finalLine, replaceReply } from "./replay.js";
import { current, InnStore, type Attempt, type Game, type Version } from "./save.js";

function required(value: unknown, max = 80): string {
  if (typeof value !== "string" || !value.trim() || value.length > max || value.includes("\0"))
    throw new LocalError(`需要 1 至 ${max} 个字符`);
  return value.trim();
}

function itemOf(scene: Scene, value: unknown): Item {
  if (!thingsOf(scene).includes(value as Item)) throw new LocalError("请选择已有实物");
  return value as Item;
}

function neighbors(scene: Scene) {
  return scene.away ? [] : present(scene).filter(name => name !== heroOf(scene));
}
function focusOf(scene: Scene) {
  if (scene.away) return "";
  const names = neighbors(scene);
  if (!names.length) return scene.director ? surroundings : "";
  return names.includes(scene.focus) || (scene.focus === everyone && names.length > 1) ? scene.focus : names[0]!;
}

function actionOf(data: Record<string, unknown>, scene: Scene, last?: Version): Action {
  switch (data.kind) {
    case "play":
    case "rewrite": {
      const raw = required(data.text, 1600);
      const to = typeof data.to === "string" ? data.to : focusOf(scene);
      const result = bindInput(words(scene))(raw, {
        to,
        place: here(scene),
        whisper: data.whisper === true,
        nearby: neighbors(scene),
        director: !!scene.director,
        rp: !!scene.rp,
      });
      if (result.error) throw new LocalError(result.error);
      const action: Action = result.kind === "think" ? { kind: "think" } : actionOf(result, scene);
      return {
        ...action,
        raw,
        ...(result.aside ? { aside: required(result.aside, 1600) } : {}),
        ...(result.cue ? { cue: required(result.cue, 180) } : {}),
      };
    }
    case "cast": {
      if (!scene.book || scene.until !== null) throw new LocalError("当前不能创建人物");
      const place = here(scene);
      if (data.reserveId !== undefined) {
        const card = scene.reserved!.find(r => r.id === data.reserveId);
        if (!card) throw new LocalError("预留不存在");
        return {
          kind: "cast",
          casting: { place, source: card.source, reserveId: card.id, origin: "玩家", react: false },
        };
      }
      if (data.mode !== "now" && data.mode !== "elsewhere") throw new LocalError("请选择人物的出场方式");
      return {
        kind: "cast",
        casting: {
          place: data.mode === "now" ? place : otherSite(scene, place),
          source: cardSource(data.source),
          origin: "玩家",
          react: false,
        },
      };
    }
    case "talk":
      if (typeof data.whisper !== "boolean") throw new LocalError("需要指定交谈范围");
      return {
        kind: "talk",
        text: required(data.text, 1600),
        to: required(data.to),
        whisper: data.whisper,
        ...(data.gift !== undefined ? { gift: itemOf(scene, data.gift) } : {}),
      };
    case "look":
      return {
        kind: "look",
        text: required(data.text, 1600),
        ...(data.close ? { close: true } : data.aloud ? { aloud: true } : {}),
      };
    case "letter":
      return { kind: "letter", text: required(data.text, 600), to: required(data.to) };
    case "reroll":
    case "rephrase":
    case "editReply":
      if (!last) throw new LocalError("没有上一轮");
      if (data.kind === "reroll" && data.text !== undefined) {
        if (last.action.kind !== "talk" && last.action.kind !== "look") throw new LocalError("请改写上一轮的完整输入");
        return actionOf(
          {
            ...last.action,
            kind: "rewrite",
            to: last.action.kind === "look" ? surroundings : last.action.to,
            whisper: last.action.kind === "look" ? last.action.close : last.action.whisper,
            text: data.text,
          },
          scene,
        );
      }
      return last.action;
    case "wait":
      if (typeof data.minutes !== "number" || typeof data.away !== "boolean")
        throw new LocalError("请指定地点和等待时长");
      return { kind: "wait", minutes: data.minutes, away: data.away };
    case "move":
      if (typeof data.to !== "string" || !sitesOf(scene).includes(data.to)) throw new LocalError("目的地无效");
      return {
        kind: "move",
        to: data.to,
        ...(data.pickup !== undefined ? { pickup: itemOf(scene, data.pickup) } : {}),
      };
    case "give":
      return { kind: "give", item: itemOf(scene, data.item ?? key), to: required(data.to) };
    case "take":
    case "drop":
      return { kind: data.kind, item: itemOf(scene, data.item) };
    case "listen":
    case "stop":
    case "continue":
      return { kind: data.kind };
    default:
      throw new LocalError("未知操作");
  }
}

function visible(events: Entry[], player: string) {
  return events.filter(e => e.seen.includes(player)).map(({ seen, ...publicEntry }) => publicEntry);
}

function metrics(run: Attempt) {
  return {
    id: run.id,
    status: run.status,
    requests: run.decisions.reduce((n, d) => n + d.requests, 0),
    worldRequests: run.decisions.reduce((n, d) => n + (d.who === director ? d.requests : 0), 0),
    authorRequests: run.decisions.reduce((n, d) => n + (d.who === author ? d.requests : 0), 0),
    tools: run.decisions.reduce((n, d) => n + d.tools.length, 0),
    firstMs: run.firstMs,
    durationMs: run.status === "running" ? Date.now() - Date.parse(run.started) : run.durationMs,
    error:
      run.error && ["terminated", "fetch failed", "Connection error."].includes(run.error)
        ? "模型连接中断，已保留上次进度。可以再试一次。"
        : run.error,
  };
}

function addCost(run: Attempt, prior?: Version["cost"]) {
  const { requests, worldRequests, authorRequests, durationMs } = metrics(run);
  return {
    requests: requests + (prior?.requests ?? 0),
    worldRequests: worldRequests + (prior?.worldRequests ?? 0),
    authorRequests: authorRequests + (prior?.authorRequests ?? 0),
    durationMs: durationMs + (prior?.durationMs ?? 0),
  };
}

function surroundingsOf(scene: Scene) {
  const place = here(scene);
  const visibleThings = scene.away
    ? []
    : [place, ...present(scene)]
        .map(holder => ({
          holder,
          items: possessions(scene, holder),
        }))
        .filter(group => group.items.length);
  return {
    place,
    visibleThings,
    time: scene.time,
    away: scene.away,
    destination: scene.rp?.destination,
    condition: scene.away ? "" : condition(scene, place),
  };
}

export class InnService {
  private game: Game;
  private readonly store: InnStore;
  private active: Active | null = null;
  private readonly models: ModelProfiles;
  constructor(
    directory: string,
    private readonly product = false,
  ) {
    this.store = new InnStore(directory, product);
    this.models = new ModelProfiles(directory, product);
    this.game = this.recover(this.store.open());
  }

  modelSettings() {
    return this.models.view();
  }
  updateModels(data: Record<string, unknown>) {
    if (this.active) throw new LocalError("请等当前操作结束后再调整模型", 409);
    return this.models.update(data);
  }

  private recover(game: Game) {
    const interrupted = game.runs.at(-1);
    if (interrupted?.status === "running") {
      interrupted.status = "failed";
      interrupted.error = "上次操作意外中断，保留原进度与请求记录。";
      this.store.save(game);
    }
    return game;
  }

  view(known?: string | null) {
    const g = this.game,
      a = this.active;
    const player = heroOf(g.base);
    const last = g.runs.at(-1);
    const progress = {
      product: this.product,
      welcome: g.id === "welcome",
      model: this.models.modelId,
      modelVersion: this.models.version,
      id: g.id,
      revision: g.revision,
      lastRun: last ? metrics(last) : null,
      active: a
        ? {
            ...metrics(a.run),
            casting: a.run.decisions.at(-1)?.who === author,
            events: visible(a.step.events, player),
            preview: a.preview,
            reroll: a.reroll,
            canInterject: !!a.cutPoint,
            cutTime: a.cutPoint?.scene.time,
            ...surroundingsOf(a.step.scene),
          }
        : null,
    };
    // The committed story is immutable at a given save and revision, even during a reroll.
    if (known === g.id + "." + g.revision) return { ...progress, partial: true };
    if (g.id === "welcome") return progress;
    const scene = current(g);
    const latest = g.choices[g.selected];
    const selected = latest && g.runs.find(r => r.id === latest.runId);
    const nearby = neighbors(scene);
    const rp = !!scene.rp;
    const latestAction = latest?.action;
    return {
      ...progress,
      title: g.title ?? "",
      vocabulary: words(scene),
      player,
      story: scene.book?.title,
      script: scene.book?.script,
      sites: sitesOf(scene),
      objects: thingsOf(scene),
      ...surroundingsOf(scene),
      setting: scene.book?.opening ?? (rp ? opening("你") : setting + "你是住在楼上的旅客。"),
      rp,
      walkMinutes,
      director: !!scene.director,
      hasKey: scene.key === player,
      until: scene.until,
      focus: focusOf(scene),
      nearby,
      people: publicPeople(scene).map(({ name, role, description, atStart }) => ({ name, role, description, atStart })),
      events: visible(g.past, player),
      latest: visible(latest?.events ?? [], player),
      talk: latestAction?.kind === "talk" || latestAction?.kind === "look" ? latestAction : null,
      turn: latest
        ? {
            action: latest.action.kind === "cast" ? { kind: "cast" } : latest.action,
            vocabulary: words(g.base),
            editable: !!latest.decisions,
            variant: latest.variant,
            canRephrase: !!finalLine(latest),
            regenerate: latest.decisions ? latest.decisions.length > 0 : !!selected?.decisions.length,
            nearby: neighbors(g.base),
            focus: focusOf(g.base),
            ...surroundingsOf(g.base),
          }
        : null,
      selected: g.selected,
      count: g.choices.length,
      selectedRun: latest?.cost ?? (selected ? metrics(selected) : null),
    };
  }

  creator() {
    const g = this.game,
      scene = current(g);
    if (!scene.book || g.id === "welcome") throw new LocalError("请先选择剧本");
    return {
      id: g.id,
      revision: g.revision,
      book: scene.book,
      people: scene.people,
      reserved: scene.reserved,
      maxCast,
      free: slots(scene),
    };
  }

  review() {
    const g = this.game;
    if (g.id === "welcome") throw new LocalError("请先选择剧本");
    return {
      id: g.id,
      revision: g.revision,
      scene: current(g),
      runs: g.runs,
      events: g.past.concat(g.choices[g.selected]?.events ?? []),
      selectedRunId: g.choices[g.selected]?.runId,
    };
  }

  list() {
    return this.store.list();
  }

  cancel(id?: unknown, keep = false) {
    if (!this.active || (id !== undefined && this.active.run.id !== id)) return false;
    if (keep && !this.active.cutPoint) return false;
    this.active.cut = keep;
    this.active.controller.abort();
    return true;
  }

  private commit(next: Game) {
    this.store.save(next);
    this.game = next;
  }

  start(data: Record<string, unknown>): void {
    const g = this.game;
    if (data.worldId !== g.id) throw new LocalError("存档已切换，请刷新", 409);
    const id = required(data.commandId);
    const command = JSON.stringify(data, Object.keys(data).sort());
    const previous = g.runs.find(r => r.id === id);
    if (previous) {
      if (previous.command !== command) throw new LocalError("命令号已被其他操作使用", 409);
      return;
    }
    if (data.revision !== g.revision || this.active) throw new LocalError("进度已变或正在运行，请刷新", 409);
    if (data.kind === "story") {
      this.game = this.store.startStory(data);
      return;
    }
    if (g.id === "welcome" && data.kind !== "load") throw new LocalError("请先选择剧本");
    if (data.kind === "rename") {
      const title = data.title === "" ? "" : required(data.title, 32);
      this.commit({ ...g, title, revision: g.revision + 1 });
      return;
    }
    if (data.kind === "new") {
      if (typeof data.count !== "number") throw new LocalError("需要指定人数");
      if (data.director !== undefined && typeof data.director !== "boolean") throw new LocalError("天意开关无效");
      this.game = this.store.create(data.count, data.director === true);
      return;
    }
    if (data.kind === "load") {
      const game = this.recover(this.store.load(required(data.id)));
      this.store.select(game);
      this.game = game;
      return;
    }
    if (data.kind === "select") {
      const index = data.index;
      if (typeof index !== "number" || !g.choices[index] || current(g).until !== null)
        throw new LocalError("无法选择这个版本");
      this.commit({ ...g, revision: g.revision + 1, selected: index });
      return;
    }
    const last = g.choices[g.selected];
    if (data.kind === "settings" || data.kind === "reserve" || data.kind === "release") {
      const scene = structuredClone(current(g));
      editStory(scene, data);
      this.commit({
        ...g,
        revision: g.revision + 1,
        base: scene,
        past: g.past.concat(last?.events ?? []),
        choices: [],
        selected: -1,
      });
      return;
    }
    if (data.kind === "adjust") {
      const scene = structuredClone(current(g));
      if (scene.until !== null) throw new LocalError("请先结束本次推进");
      const entry = adjustOwner(scene, itemOf(scene, data.item), required(data.to));
      if (last) {
        const adjusted: Version = { ...last, scene, events: [...last.events, entry], variant: "adjusted" };
        this.commit({ ...g, revision: g.revision + 1, choices: [...g.choices, adjusted], selected: g.choices.length });
      } else this.commit({ ...g, revision: g.revision + 1, base: scene, past: [...g.past, entry] });
      return;
    }
    const reroll =
      data.kind === "reroll" || data.kind === "rephrase" || data.kind === "rewrite" || data.kind === "editReply";
    if (reroll && (!last || current(g).until !== null)) throw new LocalError("没有可重演的上一轮");
    const base = reroll ? g.base : current(g);
    const action = actionOf(data, base, last);
    const wording = data.kind === "rephrase" && last ? finalLine(last) : undefined;
    if (data.kind === "rephrase" && !wording) throw new LocalError("只能替换最后一次可见决定的措辞");
    const step =
      wording && last
        ? { scene: last.scene, events: last.events.slice(0, last.events.indexOf(wording)) }
        : begin(structuredClone(base), action);
    const editing = data.kind === "editReply";
    const choices = editing ? replaceReply(step, last!, data.index, required(data.text, 1600)) : [];
    if (!this.models.ready && (wording || pending(step)))
      throw new LocalError("请先在「模型」里设置可用的服务和凭据", 503);
    const run: Attempt = {
      id,
      model: this.models.modelId ?? "",
      command,
      started: new Date().toISOString(),
      status: "running",
      decisions: [],
      durationMs: 0,
      firstMs: null,
      error: null,
    };
    this.commit({ ...g, runs: [...g.runs.slice(-49), run] });
    this.active = {
      step,
      controller: new AbortController(),
      run,
      preview: null,
      reroll,
      editing,
      choices,
      cut: false,
      ...(wording ? { wording } : {}),
    };
    void this.execute(this.active, action);
  }

  private modelFor(who: string) {
    return this.models.runtime(who === director ? "directorModel" : who === author ? "authorModel" : "modelId");
  }

  private async execute(active: Active, action: Action) {
    const started = performance.now();
    const g = this.game;
    const { controller, run, step, reroll } = active;
    const last = g.choices[g.selected];
    const continuing = action.kind === "continue" || action.kind === "stop";
    const past = reroll ? g.past : g.past.concat(last?.events ?? []);
    const source =
      reroll && !active.editing && last && JSON.stringify(last.action) === JSON.stringify(action) ? last : undefined;
    const elapsed = () => Math.round(performance.now() - started);
    try {
      if (active.wording || active.editing || pending(step)) {
        await runCandidate(active, {
          worldId: g.id,
          past,
          source,
          elapsed,
          modelFor: who => this.modelFor(who),
          checkpoint: () => this.store.save(g),
        });
      }
      if (!active.cut) controller.signal.throwIfAborted();
      run.durationMs = elapsed();
      run.status = step.scene.until === null ? "completed" : "paused";
      const variant = active.wording ? "rephrased" : active.cut ? "interjected" : active.editing ? "edited" : undefined;
      const version: Version = {
        ...step,
        action,
        runId: run.id,
        cost: addCost(run),
        decisions: active.choices,
        ...(variant ? { variant } : {}),
      };
      const next = { ...g, revision: g.revision + 1 };
      if (continuing && last) {
        next.choices = [...g.choices];
        const original = g.runs.find(r => r.id === last.runId);
        next.choices[g.selected] = {
          ...last,
          runId: run.id,
          scene: step.scene,
          events: last.events.concat(step.events),
          cost: addCost(run, last.cost ?? (original ? metrics(original) : undefined)),
          ...(last.decisions ? { decisions: last.decisions.concat(active.choices) } : {}),
          ...(active.cut ? { variant: "interjected" } : {}),
        };
      } else if (reroll) {
        next.choices = [...g.choices, version];
        next.selected = next.choices.length - 1;
      } else {
        next.base = current(g);
        next.past = past;
        next.choices = [version];
        next.selected = 0;
      }
      this.commit(next);
    } catch (err) {
      run.status = controller.signal.aborted ? "cancelled" : "failed";
      run.durationMs = elapsed();
      const message = err instanceof Error ? err.message : "此次行动失败";
      run.error = controller.signal.aborted
        ? "已停止，本轮未保存。"
        : err instanceof Error && err.name === "TimeoutError"
          ? "本次回应超时，本轮未保存。"
          : this.models.redact(message).slice(0, 300);
      try {
        this.store.save(g);
      } catch {
        run.error = "存档写入失败，请检查目录是否可写。";
      }
    } finally {
      this.active = null;
    }
  }
}
