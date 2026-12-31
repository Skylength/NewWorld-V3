import { LocalError } from "../local/http.js";

import {
  director,
  everyone,
  hall,
  initialHolders,
  key,
  places,
  residents,
  startTime,
  surroundings,
  thoughts,
  walkMinutes,
  type Item,
  type Place,
} from "./setting.js";
import { considerEntrance, dispatch, interest, type Fact, type Letter, type Watch } from "./events.js";
import {
  author,
  buildStory,
  heroOf,
  homeOf,
  labelOf,
  maxCast,
  otherSite,
  secondOf,
  sitesOf,
  slots,
  thingsOf,
  type Book,
  type Casting,
  type Profile,
  type Reservation,
} from "./stories.js";

export interface Mind {
  journal: string;
  read?: number[];
  wake: { at: number; reason: string; incidental?: boolean; place?: Place } | null;
  watch?: Watch | null;
}
export type Person = Profile &
  Mind & {
    id?: string;
    origin?: "剧本" | Casting["origin"];
    source?: string;
    contacts?: string[];
    atStart?: boolean;
    place?: Place;
    walk?: { to: Place; at: number };
  };
export interface Director extends Mind {
  condition: string;
  pierCondition?: string;
}
export interface Entry {
  time: number;
  place?: Place;
  by: string;
  to: string;
  text: string;
  whisper: boolean;
  seen: string[];
  fact?: Fact;
}
export interface Opportunity {
  who: string;
  reason: string;
  cue?: string;
  place?: Place;
  casting?: Casting;
  announcement?: string;
  observer?: string;
  close?: boolean;
  worldEvent?: boolean;
  from?: string;
  whisper?: boolean;
  returnAnswer?: boolean;
}
export interface Scene {
  time: number;
  away: boolean;
  people: Person[];
  letters?: Letter[];
  director?: Director;
  book?: Book;
  reserved?: Reservation[];
  key?: string;
  // Absent on the original single-room saves.
  rp?: { place: Place; destination?: Place; goods: Record<Item, string>; next: number; lastActive?: number };
  focus: string;
  queue: Opportunity[];
  until: number | null;
}
export interface Step {
  scene: Scene;
  events: Entry[];
}
export type Talk = { kind: "talk"; text: string; to: string; whisper: boolean; gift?: Item };
export type Look = { kind: "look"; text: string; close?: boolean; aloud?: boolean };
export type Action = (
  | Talk
  | Look
  | { kind: "cast"; casting: Casting }
  | { kind: "think" }
  | { kind: "listen" }
  | { kind: "letter"; text: string; to: string }
  | { kind: "wait"; minutes: number; away: boolean }
  | { kind: "move"; to: Place; pickup?: Item }
  | { kind: "take" | "drop"; item: Item }
  | { kind: "give"; item?: Item; to: string }
  | { kind: "continue" }
  | { kind: "stop" }
) & { aside?: string; raw?: string; cue?: string };
export interface Intention {
  text?: string;
  note?: string;
  after?: number;
  reason?: string;
  watch?: Watch | "none";
}
export interface PersonalChoice extends Intention {
  letter?: { to: string; text: string };
  to?: string;
  whisper?: boolean;
  giveKey?: string;
  transfer?: { item: Item; to: string };
  take?: Item;
  walk?: Place;
  observe?: boolean;
  encounter?: boolean;
}
export interface WorldChoice extends Intention {
  condition?: string;
  involve?: string;
  create?: string;
  introduce?: string;
}
export type Choice = PersonalChoice | WorldChoice | { birth: Profile & { id: string }; text?: never };

export function newWorld(data: Record<string, unknown>, product: boolean): Scene {
  const { book, people, goods } = buildStory(data, product);
  const place = book.sites[0].name;
  return {
    book,
    people,
    reserved: [],
    time: startTime,
    away: false,
    queue: [],
    until: null,
    focus: people.find(p => p.place === place)?.name ?? surroundings,
    director: { condition: "", journal: "", wake: null },
    rp: { place, goods, next: 0, lastActive: startTime },
  };
}

export function newScene(count: number, withDirector = false): Scene {
  if (!Number.isInteger(count) || count < 1 || count > residents.length) throw new LocalError("请选择一至三人");
  const { [key]: keyHolder, ...goods } = initialHolders;
  return {
    time: startTime,
    away: false,
    key: keyHolder!,
    focus: residents[0]!.name,
    queue: [],
    until: null,
    rp: { place: hall, goods, next: 0, lastActive: startTime },
    people: residents.slice(0, count).map(r => ({ ...r, journal: "", wake: null, place: hall })),
    ...(withDirector ? { director: { condition: "", journal: "", wake: null, watch: null } } : {}),
  };
}

export function clock(time: number): string {
  return `第${Math.floor(time / 1440) + 1}天 ${String(Math.floor(time / 60) % 24).padStart(2, "0")}:${String(time % 60).padStart(2, "0")}`;
}

export function here(scene: Scene): Place {
  return scene.rp?.place ?? hall;
}

export function at(scene: Scene, who: string): Place {
  return who === heroOf(scene) ? here(scene) : (scene.people.find(p => p.name === who)?.place ?? homeOf(scene));
}

export function present(scene: Scene, place = here(scene)): string[] {
  const names = scene.people.filter(p => !p.walk && (p.place ?? hall) === place).map(p => p.name);
  if (!scene.away && here(scene) === place) names.push(heroOf(scene));
  return names;
}

export function condition(scene: Scene, place: Place) {
  return (place === secondOf(scene) ? scene.director?.pierCondition : scene.director?.condition) ?? "";
}

export function mindOf(scene: Scene, who: string): Mind {
  const mind = who === director ? scene.director : scene.people.find(p => p.name === who);
  if (!mind) throw new Error("未找到当前主体");
  return mind;
}

export function owner(scene: Scene, item: Item) {
  return !scene.book && item === key ? scene.key : scene.rp?.goods[item];
}
export function possessions(scene: Scene, holder: string) {
  return thingsOf(scene).filter(item => owner(scene, item) === holder);
}

function record(step: Step, place: Place, text: string, by = "", to = everyone, whisper = false): Entry {
  const { scene } = step;
  const seen = whisper ? [by, to] : present(scene, place);
  const entry = { time: scene.time, place, by, to, text, whisper, seen };
  step.events.push(entry);
  return entry;
}

export function describe(e: Entry): string {
  const source =
    e.by === director
      ? e.to === everyone
        ? "周围动静："
        : e.to + "近看所见（未公开）："
      : e.by
        ? e.by + (e.to === everyone ? "" : (e.whisper ? "私下对" : "对") + e.to) + "："
        : "";
  return "[" + clock(e.time) + (e.place ? " " + e.place : "") + "] " + source + e.text;
}

function occurred(step: Step, place: Place, text: string, fact: Fact, stopped = false) {
  const e = record(step, place, text);
  e.fact = fact;
  if (!stopped) dispatch(step.scene, e, fact, place);
  if (fact.event === "arrive") {
    if (step.scene.book) meet(step, place, fact.target, stopped);
    collectLetters(step, place, fact.target);
  }
}

// First contact only grants access to the present. Earlier events retain their
// original witnesses even if the two people now know one another.
function meet(step: Step, place: Place, arriving: string, stopped: boolean) {
  const { scene } = step,
    player = heroOf(scene);
  const names = present(scene, place);
  for (const person of scene.people) {
    if (!names.includes(person.name)) continue;
    const contacts = person.contacts!;
    if (names.includes(player) && !contacts.includes(player)) {
      record(step, place, person.name + "（" + person.role + "） · " + person.description);
    }
    for (const name of names) if (name !== person.name && !contacts.includes(name)) contacts.push(name);
  }
  if (arriving !== player || stopped) return;
  let review = false;
  for (const card of scene.reserved ?? []) {
    if (card.place && card.place !== place) continue;
    if (!card.when) queueBirth(scene, { place, source: card.source, reserveId: card.id, origin: "玩家", react: true });
    else review = true;
  }
  if (review && scene.director)
    scene.queue.push({
      who: director,
      place,
      reason: player + "刚刚抵达，按实际见闻判断人物登场契机是否成立，未成立可沉默。",
    });
}

export function absent(scene: Scene, place: Place, from: string) {
  const nearby = present(scene, place);
  const player = heroOf(scene);
  if (!scene.book) return [player, ...scene.people.map(p => p.name)].filter(name => !nearby.includes(name));
  const known =
    from === player
      ? scene.people.filter(p => p.contacts!.includes(player)).map(p => p.name)
      : scene.people.find(p => p.name === from)!.contacts!;
  return known.filter(name => !nearby.includes(name));
}

function leaveLetter(step: Step, from: string, to: string, text: string) {
  const { scene } = step;
  const place = at(scene, from);
  if (!scene.rp || !absent(scene, place, from).includes(to))
    throw new LocalError("只能给不在这里的熟人留字条，在场时可直接私语");
  if (!text.trim()) throw new LocalError("字条不能为空");
  (scene.letters ??= []).push({ from, to, time: scene.time, place, text });
  step.events.push({
    time: scene.time,
    place,
    by: "",
    to,
    whisper: true,
    seen: [from],
    text: from + "在" + place + "给" + to + "留了一张字条。「" + text + "」",
  });
}

function collectLetters(step: Step, place: Place, who: string) {
  const { scene } = step;
  if (!scene.letters?.length) return;
  const waiting = scene.letters.filter(l => l.place === place && l.to === who);
  if (!waiting.length) return;
  scene.letters = scene.letters.filter(l => l.place !== place || l.to !== who);
  for (const letter of waiting) {
    step.events.push({
      time: scene.time,
      place,
      by: "",
      to: who,
      whisper: true,
      seen: [who],
      text: who + "收到了" + letter.from + "在" + clock(letter.time) + "留下的字条。「" + letter.text + "」",
    });
  }
  if (who !== heroOf(scene))
    scene.queue.push({ who, reason: "你刚读到留给自己的字条，旁人不知道内容。自行决定是否处理，不必念出来。" });
}

function invite(scene: Scene, who: string, reason: string, from: string, whisper = false, returnAnswer = false): void {
  if (who === heroOf(scene)) return;
  const person = scene.people.find(p => p.name === who);
  if (person?.wake?.incidental) person.wake = null;
  const existing = scene.queue.find(q => q.who === who && q.from === from && !!q.whisper === whisper);
  if (existing) {
    existing.reason += reason;
    existing.returnAnswer ||= returnAnswer;
  } else scene.queue.push({ who, from, reason, whisper, returnAnswer });
}

function put(scene: Scene, item: Item, to: string) {
  if (!scene.book && item === key) scene.key = to;
  else if (scene.rp) scene.rp.goods[item] = to;
}

export function adjustOwner(scene: Scene, item: Item, to: string): Entry {
  const old = owner(scene, item);
  const player = heroOf(scene),
    isSite = sitesOf(scene).includes(to);
  if (!old || (!scene.people.some(p => p.name === to) && to !== player && !(scene.rp && isSite))) {
    throw new LocalError("物品或归属无效");
  }
  if (old === to) throw new LocalError("该物品已在这里");
  put(scene, item, to);
  const seen = [player, ...scene.people.filter(p => p.name === old || p.name === to).map(p => p.name)];
  const state = isSite ? "放在" + to : "由" + to + "持有";
  return {
    time: scene.time,
    by: "",
    to: everyone,
    whisper: false,
    seen,
    text: "主人调整 · " + item + "现" + state + "。",
  };
}

function exchange(step: Step, who: string, item: Item, to: string, take = false, notify = true) {
  const { scene } = step;
  const place = at(scene, who);
  const from = take ? place : who;
  if (owner(scene, item) !== from) throw new LocalError(take ? "现场没有可拿的" + item : who + "没有" + item);
  if (from === to || (to === place ? !scene.rp : !present(scene, place).includes(to)))
    throw new LocalError("只能交给同在此地的另一个人");
  put(scene, item, to);
  const text = take
    ? who + "拿起了" + item + "。"
    : to === place
      ? who + "在" + place + "放下了" + item + "。"
      : who + "把" + item + "交到了" + to + "手中。";
  occurred(step, place, text, { event: take ? "take" : to === place ? "drop" : "give", target: item, from, to });
  if (notify && !take && to !== place) invite(scene, to, "你刚收到" + item + "。", from);
}

function finishAdvance(step: Step, stopped = false) {
  const { scene } = step;
  for (const p of scene.people) if (p.wake?.incidental) p.wake = null;
  if (scene.director?.wake?.incidental) scene.director.wake = null;
  arrive(step, stopped);
  if (!scene.queue.length) scene.until = null;
}

function arrive(step: Step, stopped = false) {
  const { scene } = step;
  const player = heroOf(scene);
  if (scene.away) {
    scene.away = false;
    const rp = scene.rp;
    if (rp?.destination) {
      const arrived = scene.time === scene.until;
      if (arrived) rp.place = rp.destination;
      delete rp.destination;
      const place = rp.place;
      const details = scene.book
        ? scene.book.sites.find(s => s.name === place)!.description
        : places[place as keyof typeof places];
      occurred(
        step,
        place,
        player + (arrived ? "抵达" : "折回") + place + "。" + details,
        { event: "arrive", target: player },
        stopped,
      );
    } else {
      occurred(
        step,
        homeOf(scene),
        scene.book ? player + "结束独处，回到" + homeOf(scene) + "。" : "旅客从客房下楼，回到大堂。",
        { event: "arrive", target: player },
        stopped,
      );
    }
  }
}

/** Leave at the last completed decision, keeping actual appointments and journeys. */
export function interject(step: Step) {
  step.scene.queue = [];
  finishAdvance(step, true);
}

function scheduleWait(scene: Scene, minutes: number) {
  const { people, rp } = scene;
  // Time spent waiting for an imminent decision should not force a world
  // review. Count game minutes across commands, not how often the player clicks.
  const earliest = rp ? (rp.lastActive ??= scene.time) + walkMinutes : scene.time;
  if (scene.time + minutes < earliest) return;
  const mind = scene.director;
  if (mind && !mind.wake && !mind.watch && !scene.queue.some(q => q.who === director)) {
    mind.wake = {
      incidental: true,
      at: Math.max(earliest, scene.time + Math.ceil(minutes / 2)),
      place: here(scene),
      reason: "一段时间经过，回顾公开局势。只在有自然契机时推进，允许留白。",
    };
  }
  // One opening, not a compulsory model round for the entire cast.
  for (let i = 0; i < people.length; i++) {
    const index = ((rp?.next ?? 0) + i) % people.length;
    const p = people[index]!;
    if (p.walk || p.wake || p.watch) continue;
    p.wake = {
      incidental: true,
      at: Math.max(earliest, scene.time + Math.ceil(rp ? minutes / 3 : (minutes * (index + 1)) / (people.length + 1))),
      reason: "手头有一段空闲，自行考虑眼下想做的事，也可以什么都不做。",
    };
    if (rp) {
      rp.next = (index + 1) % people.length;
      break;
    }
  }
}

export function begin(scene: Scene, action: Action): Step {
  const step: Step = { scene, events: [] };
  const player = heroOf(scene);
  if (action.kind === "continue" || action.kind === "stop") {
    if (scene.until === null) throw new LocalError("没有待继续的进度");
    if (action.kind === "stop") interject(step);
    return step;
  }
  if (scene.until !== null) throw new LocalError("请先继续或结束当前推进", 409);
  const place = here(scene);
  scene.until = scene.time;
  if (action.aside) {
    step.events.push({
      time: scene.time,
      place,
      by: player,
      to: thoughts,
      text: action.aside,
      whisper: true,
      seen: [player],
    });
  }
  if (action.kind === "cast") {
    queueBirth(scene, action.casting);
  } else if (action.kind === "think") {
    if (!action.aside) throw new LocalError("心声不能为空");
  } else if (action.kind === "letter") {
    leaveLetter(step, player, action.to, action.text);
  } else if (action.kind === "listen") {
    const { people, rp } = scene;
    const start = rp?.next ?? 0;
    const p = people
      .slice(start)
      .concat(people.slice(0, start))
      .find(p => present(scene).includes(p.name));
    if (!p) throw new LocalError("附近没有人可以旁听");
    record(step, place, player + "安静下来，听身旁的人说话。");
    scene.queue.push({ who: p.name, reason: "此刻有机会继续刚才的事。按自己的意愿行动，也可以沉默。" });
    if (rp) rp.next = (people.indexOf(p) + 1) % people.length;
  } else if (action.kind === "move") {
    if (!scene.rp || !sitesOf(scene).includes(action.to) || action.to === place) throw new LocalError("不能前往该地点");
    if (action.pickup) exchange(step, player, action.pickup, player, true);
    occurred(step, place, player + "离开" + place + "，动身前往" + action.to + "。", {
      event: "leave",
      target: player,
    });
    scene.rp.destination = action.to;
    scene.away = true;
    scene.until += walkMinutes;
  } else if (action.kind === "wait") {
    if (!Number.isSafeInteger(action.minutes) || action.minutes < 1 || action.minutes > 4320)
      throw new LocalError("每次可等待 1 分钟至 3 天");
    if (action.away) {
      if (place !== homeOf(scene)) throw new LocalError("请先回" + homeOf(scene) + "再休息");
      occurred(step, place, scene.book ? player + "离开人群，暂时独处。" : "旅客离开大堂，回到楼上客房。", {
        event: "leave",
        target: player,
      });
      scene.away = true;
    } else
      record(
        step,
        place,
        scene.book
          ? player + "在" + place + "留下等候。"
          : place === hall
            ? "旅客在堂里坐下，安静旁听。"
            : "旅客在渡口停下，静候片刻。",
      );
    scene.until += action.minutes;
    scheduleWait(scene, action.minutes);
  } else if (action.kind === "look") {
    if (!scene.director) throw new LocalError("本局未启用天意");
    if (action.aloud) {
      record(step, place, action.text, player);
      scene.queue.push({
        who: director,
        place,
        observer: player,
        announcement: action.text,
        reason: player + "刚刚当众开口，原话在最新公开见闻里。结合实情判断谁能听见、有无登场契机，不能替旁人作决定。",
      });
    } else {
      step.events.push({
        time: scene.time,
        place,
        by: player,
        to: surroundings,
        text: action.text,
        whisper: false,
        seen: [player],
      });
      scene.queue.push({
        who: director,
        place,
        observer: player,
        close: !!action.close,
        reason: player + "正在尝试观察或行动。意图没有向旁人公开。只呈现可感知的反馈：" + action.text,
      });
    }
  } else if (action.kind === "give") {
    exchange(step, player, action.item ?? key, action.to);
  } else if (action.kind === "take" || action.kind === "drop") {
    if (!scene.rp) throw new LocalError("旧档只支持交接钥匙");
    exchange(step, player, action.item, action.kind === "take" ? player : place, action.kind === "take");
  } else if (action.kind === "talk") {
    const others = present(scene).filter(p => p !== player);
    const targets = action.to === everyone ? others : [...new Set(action.to.split("、"))];
    if (
      !targets.length ||
      targets.some(p => !others.includes(p)) ||
      ((action.whisper || action.gift) && (targets.length !== 1 || action.to === everyone))
    ) {
      throw new LocalError("请选择在场的说话对象");
    }
    if (action.gift) exchange(step, player, action.gift, action.to, false, false);
    scene.focus = action.to === everyone ? everyone : targets[0]!;
    record(step, place, action.text, player, action.to, action.whisper);
    for (const who of targets)
      invite(
        scene,
        who,
        player +
          (action.gift ? "递给你" + action.gift + "并向你开口。" : targets.length > 1 ? "向你们开口。" : "向你开口。"),
        player,
        action.whisper,
      );
    if (!action.whisper) considerEntrance(scene, place, { speech: action.text });
  }
  if (action.cue) {
    for (const turn of scene.queue) {
      if (turn.from === player || turn.observer === player || action.kind === "listen") turn.cue = action.cue;
    }
  }
  return step;
}

function advance(step: Step) {
  const { scene } = step;
  const mind = scene.director;
  const next = Math.min(mind?.wake?.at ?? Infinity, ...scene.people.map(p => p.walk?.at ?? p.wake?.at ?? Infinity));
  if (next > scene.until!) {
    scene.time = scene.until!;
    finishAdvance(step);
    return;
  }
  scene.time = next;
  // People arriving together can see one another before any reminder is delivered.
  const arrivals = scene.people.filter(p => p.walk?.at === next);
  for (const p of arrivals) {
    p.place = p.walk!.to;
    delete p.walk;
  }
  if (scene.time === scene.until) arrive(step);
  for (const p of arrivals)
    occurred(step, p.place!, p.name + "到了" + p.place + "。", { event: "arrive", target: p.name });
  const scheduled = scene.queue.length || [mind, ...scene.people].some(p => p?.wake?.at === next && !p.wake.incidental);
  if (mind?.wake?.at === next) {
    if (!(scheduled && mind.wake.incidental))
      scene.queue.push({ who: director, place: mind.wake.place ?? homeOf(scene), reason: mind.wake.reason });
    mind.wake = null;
  }
  for (const p of scene.people) {
    if (p.walk || !p.wake || p.wake.at > next) continue;
    if (!(scheduled && p.wake.incidental)) scene.queue.push({ who: p.name, reason: p.wake.reason });
    p.wake = null;
  }
}

/** Pop only after budget checks. A pause keeps the next opportunity intact. */
export function pending(step: Step): Opportunity | undefined {
  const { scene } = step;
  while (!scene.queue.length && scene.until !== null) advance(step);
  const first = scene.queue[0];
  if (first && !first.whisper && !first.observer && !first.casting) {
    // A single arrival can deliver a letter, match a watch and reach an
    // appointment. Peeking again before a resume must not change the turn.
    for (let i = 1; i < scene.queue.length; i++) {
      const q = scene.queue[i]!;
      if (
        q.who !== first.who ||
        q.whisper ||
        q.observer ||
        (q.who === director && q.place !== first.place) ||
        (first.from && q.from && first.from !== q.from)
      )
        continue;
      Object.assign(first, q, { reason: first.reason + q.reason });
      scene.queue.splice(i--, 1);
    }
  }
  return scene.queue[0];
}

function remember(scene: Scene, mind: Mind, choice: Intention, place?: Place) {
  const time = scene.time;
  if (choice.watch !== undefined) mind.watch = interest(scene, choice.watch);
  if (choice.note !== undefined) mind.journal = choice.note;
  if (choice.after !== undefined) {
    mind.wake =
      choice.after === 0
        ? null
        : {
            at: time + choice.after,
            reason: choice.reason || "到自己约好的时间了，重新考虑下一步。",
            ...(place ? { place } : {}),
          };
  }
}

function queueBirth(scene: Scene, request: Casting) {
  if (!scene.book || !sitesOf(scene).includes(request.place)) throw new LocalError("人物所在地点无效");
  if (request.reserveId) {
    const card = scene.reserved?.find(r => r.id === request.reserveId);
    if (!card || card.source !== request.source || scene.queue.some(q => q.casting?.reserveId === card.id)) {
      throw new LocalError("该预留已处理");
    }
  } else if (slots(scene) <= 0) throw new LocalError(`本世界的 ${maxCast} 个 ANPC 名额已用完，预留也占名额`);
  scene.queue.push({ who: author, place: request.place, casting: request, reason: request.origin + "创建人物" });
}

function introducePerson(step: Step, request: Casting, birth: Profile & { id: string }) {
  const { scene } = step;
  const { place, origin, source, reserveId } = request;
  const name = labelOf(birth.name, "人物称谓");
  if (
    !scene.book ||
    !sitesOf(scene).includes(place) ||
    [
      heroOf(scene),
      ...sitesOf(scene),
      ...thingsOf(scene),
      ...scene.people.flatMap(p => [p.name, ...(p.aliases ?? [])]),
      ...scene.book.sites.flatMap(s => s.aliases ?? []),
    ].includes(name)
  ) {
    throw new LocalError("生成的称谓「" + name + "」与已有名称冲突，请指定不同的称谓");
  }
  if (reserveId) {
    const i = scene.reserved!.findIndex(r => r.id === reserveId);
    if (i < 0 || birth.id !== reserveId) throw new LocalError("此预留已处理");
    scene.reserved!.splice(i, 1);
  }
  if (slots(scene) <= 0 || scene.people.some(p => p.id === birth.id)) throw new LocalError("没有可用的 ANPC 名额");
  scene.people.push({ ...birth, name, place, origin, source, contacts: [], journal: "", wake: null });
  occurred(step, place, name + "来到" + place + "。", { event: "arrive", target: name });
  if (request.announcement)
    step.events.push({
      time: scene.time,
      place,
      by: "",
      to: name,
      whisper: true,
      seen: [name],
      text: "你来到此处时听见的公开话语：" + request.announcement,
    });
  if (present(scene, place).includes(heroOf(scene))) scene.focus = name;
  if (request.react)
    scene.queue.push({ who: name, reason: "你刚到这里。按你的处境和此刻所见自行决定如何行事，可以沉默。" });
}

function applyWorld(step: Step, turn: Opportunity, choice: WorldChoice) {
  const { scene } = step;
  const mind = scene.director;
  const player = heroOf(scene);
  const place = turn.place ?? homeOf(scene);
  if (
    !mind ||
    ["to", "giveKey", "transfer", "take", "walk", "whisper", "observe", "encounter", "letter"].some(k => k in choice)
  )
    throw new Error("天意只能改变环境");
  const target = turn.observer && turn.observer !== player ? turn.observer : choice.involve;
  const nearby = present(scene, place).filter(who => who !== player);
  if ((target && !nearby.includes(target)) || (choice.involve && !nearby.includes(choice.involve)))
    throw new Error("相关人物不在现场");
  if ((choice.involve || choice.condition !== undefined) && !choice.text?.trim())
    throw new Error("环境改变需要可见依据");
  if (turn.close && (!turn.observer || Object.keys(choice).some(k => k !== "text")))
    throw new Error("近看只能返回观察结果");
  if (mind.wake?.incidental) mind.wake = null;
  remember(scene, mind, choice, place);
  if (choice.condition !== undefined) {
    if (place === secondOf(scene)) mind.pierCondition = choice.condition;
    else mind.condition = choice.condition;
  }
  if (choice.text && turn.close && turn.observer) {
    step.events.push({
      by: director,
      to: turn.observer,
      place,
      text: choice.text,
      time: scene.time,
      whisper: false,
      seen: [turn.observer],
    });
  } else if (choice.text) record(step, place, choice.text, director);
  if (choice.create && choice.introduce) throw new Error("一次只能安排一个新人物");
  const heard = turn.announcement ? { announcement: turn.announcement } : {};
  if (choice.introduce) {
    const card = scene.reserved?.find(r => r.id === choice.introduce && r.when && (!r.place || r.place === place));
    if (!card) throw new Error("该人物不符合此地的登场范围");
    queueBirth(scene, { origin: "玩家", place, source: card.source, reserveId: card.id, react: true, ...heard });
  } else if (choice.create) {
    queueBirth(scene, { origin: "天意", place, source: choice.create, react: true, ...heard });
  }
  if (!target) return;
  const person = scene.people.find(p => p.name === target)!;
  if (person.wake?.incidental) person.wake = null;
  if (turn.observer === target) {
    const reason = choice.text
      ? "你主动查看后得到了现场情况，现在可回应先前的问题。"
      : "查看后没发现新情况，按自己所知回应。";
    scene.queue.unshift({
      who: target,
      reason,
      worldEvent: true,
      ...(turn.from ? { from: turn.from, returnAnswer: !!turn.returnAnswer } : {}),
    });
  } else scene.queue.push({ who: target, reason: "你注意到了周围的动静，自行选择是否回应。", worldEvent: true });
}

export function applyChoice(step: Step, turn: Opportunity, choice: Choice): void {
  if ("birth" in choice) {
    if (!turn.casting || turn.who !== author) throw new Error("人物创建任务不匹配");
    return introducePerson(step, turn.casting, choice.birth);
  }
  if (turn.casting || turn.who === author) throw new Error("缺少人物资料");
  if (step.scene.rp) step.scene.rp.lastActive = step.scene.time;
  if (turn.who === director) return applyWorld(step, turn, choice);
  if ("involve" in choice || "condition" in choice || "create" in choice || "introduce" in choice)
    throw new Error("人物不能改写世界");
  applyPersonal(step, turn, choice);
}

function applyPersonal(step: Step, turn: Opportunity, choice: PersonalChoice): void {
  const { scene } = step;
  const person = scene.people.find(p => p.name === turn.who)!;
  const who = person.name;
  const place = at(scene, who);
  const hereNow = present(scene, place);
  if (!hereNow.includes(who)) throw new Error("人物在途中");
  if (
    [choice.giveKey, choice.transfer, choice.take, choice.observe, choice.walk, choice.letter, choice.encounter].filter(
      Boolean,
    ).length > 1
  ) {
    throw new Error("一次只可执行一个现场动作");
  }
  remember(scene, person, choice);
  if (choice.text) {
    const to = choice.to ?? turn.from ?? everyone;
    const whisper = choice.whisper ?? (to === turn.from && !!turn.whisper);
    if (to === who || (to !== everyone && !hereNow.includes(to)) || (whisper && to === everyone))
      throw new Error("人物选择了不可接触的交谈对象");
    record(step, place, choice.text, who, to, whisper);
    if (choice.encounter) {
      if (!scene.book || !scene.director || whisper || turn.whisper || turn.worldEvent)
        throw new Error("当前不能公开寻人");
      scene.queue.push({ who: director, place, reason: who + "公开寻人。结合此地实际判断能否遇见，不保证一定出现。" });
    } else if (choice.observe) {
      if (!scene.director || whisper || turn.whisper || turn.worldEvent) throw new Error("当前不能请求环境观察");
      scene.queue.unshift({
        who: director,
        place,
        observer: who,
        close: true,
        reason: who + "主动观察周围：" + choice.text,
        ...(turn.from ? { from: turn.from, returnAnswer: !!turn.returnAnswer } : {}),
      });
    } else if (!choice.walk && choice.to && to !== everyone) {
      // An explicit request always gives the addressee a decision. Only the
      // automatic hand-back of an ordinary reply is limited to one round.
      invite(scene, to, who + "向你开口。", who, whisper, to !== turn.from);
    } else if (!choice.walk && turn.returnAnswer && to === turn.from) {
      invite(scene, to, who + "给了你答复。按需回应或沉默，不必客套。", who, whisper);
    }
    if (!whisper) considerEntrance(scene, place, { speech: choice.text });
  }
  if (choice.giveKey) exchange(step, who, key, choice.giveKey);
  if (choice.letter) leaveLetter(step, who, choice.letter.to, choice.letter.text);
  if (choice.transfer) exchange(step, who, choice.transfer.item, choice.transfer.to);
  if (choice.take) exchange(step, who, choice.take, who, true);
  if (choice.walk) {
    if (!scene.rp || choice.walk !== otherSite(scene, place)) throw new Error("无法前往该地点");
    occurred(step, place, who + "离开" + place + "，动身前往" + choice.walk + "。", { event: "leave", target: who });
    person.walk = { to: choice.walk, at: scene.time + walkMinutes };
    if (person.wake?.incidental) person.wake = null;
    if (person.wake) person.wake.at = Math.max(person.walk.at, person.wake.at);
    scene.queue = scene.queue.filter(q => q.who !== who && q.from !== who);
  }
}
