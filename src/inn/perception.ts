import { excerpt, openMemory } from "./memory.js";
import { director, opening, places, setting } from "./setting.js";
import { heroOf, homeOf, otherSite, sitesOf, slots } from "./stories.js";
import { interest } from "./events.js";
import {
  absent,
  at,
  clock,
  condition,
  mindOf,
  possessions,
  present,
  type Entry,
  type Opportunity,
  type Scene,
} from "./world.js";

// The model and its tools get a scoped projection, never the live scene or a
// private original character card. The authoring task has its own input.
export function perceive(worldId: string, scene: Scene, turn: Opportunity, history: Entry[], reuse: number[]) {
  const { book } = scene;
  const player = heroOf(scene),
    isWorld = turn.who === director;
  const me = scene.people.find(p => p.name === turn.who);
  const mind = mindOf(scene, turn.who);
  const place = me ? at(scene, me.name) : (turn.place ?? homeOf(scene));
  const nearby = present(scene, place);
  const others = scene.people.filter(p => p !== me && nearby.includes(p.name)).map(p => p.name + "（" + p.role + "）");
  if (nearby.includes(player)) others.push(book ? player + "（" + (book.identity || "来人") + "）" : "旅客（客人）");
  const local = condition(scene, place);
  const inventory = scene.rp
    ? [
        "此地可拾取：" +
          (possessions(scene, place).join("、") || "无") +
          "。在场者随身物品：" +
          nearby.map(name => name + "（" + (possessions(scene, name).join("、") || "无") + "）").join("、"),
        "上面是眼下的实物，以此为准。说要做、回忆和已经交接不同。" +
          sitesOf(scene).join("与") +
          "相隔五分钟路程，互相听不到谈话。",
      ]
    : ["大门钥匙在" + scene.key + "手中。"];
  const memory = openMemory(
    worldId,
    turn.who,
    history,
    turn.reason,
    mind.read ?? [],
    reuse,
    book ? 5200 : 11000,
    me?.id,
  );
  const query = [place, turn.reason, ...memory.context.slice(-2)].join(" ");
  const personal = me?.references?.map(([start, end]) => me.source!.slice(start, end)).join("\n");
  const agenda = isWorld && book && !turn.close;
  const reservations = agenda
    ? (scene.reserved ?? []).filter(
        c => c.when && (!c.place || c.place === place) && !scene.queue.some(q => q.casting?.reserveId === c.id),
      )
    : [];
  const free = agenda ? slots(scene) : 0;
  const background = book
    ? [
        "此世界的公开常识：" + excerpt(book.lore, query, 2000),
        ...(isWorld || me?.atStart ? ["开场所见（文中“你”指" + player + "，不代表当前状态）：" + book.opening] : []),
        ...(isWorld || me?.contacts?.includes(player)
          ? ["玩家的公开称谓为" + player + "。不能替玩家决定动作、言语或感情。"]
          : []),
        ...(isWorld && book.hidden ? ["仅天意知悉的暗线，不能当成公开见闻：" + excerpt(book.hidden, query, 1100)] : []),
        ...(agenda
          ? [
              "现有人物（不可重复创建，不可擅自搬动）：" +
                (scene.people.map(p => p.name + "·" + p.role + "·" + (p.walk ? "途中" : p.place)).join("，") || "暂无"),
              "可新建的重要人物名额：" + free + "。",
            ]
          : []),
        ...reservations.map(c => "待创建 " + c.id + " 的登场条件（不可泄露）：" + c.when),
      ]
    : [
        "初见时（只作过往背景）：" +
          (scene.rp ? opening(player) : setting) +
          scene.people.map(p => p.description).join(""),
      ];
  const site = book
    ? book.sites.find(s => s.name === place)!.description
    : scene.rp
      ? places[place as keyof typeof places]
      : "";
  const input = [
    me ? `你是${me.name}（${me.role}）。${me.self}` : "你是天意。",
    ...(personal
      ? ["你有权知道的过往细节（第三人称指你，按已发生的新经历更新理解）：" + excerpt(personal, query, 1600)]
      : []),
    ...(mind.watch ? ["自己在关注的下一次事件：" + JSON.stringify(interest(scene, mind.watch))] : []),
    ...background,
    "自己的便笺：" + (mind.journal || "空"),
    ...(local ? ["此地上次环境记录（以其后实际行动为准）：" + local] : []),
    `现在是${clock(scene.time)}。你关注的现场是${place}。${site} 其他在场者：${others.join("、") || "无人"}。`,
    ...inventory,
    "待办：" + (mind.wake && !mind.wake.incidental ? clock(mind.wake.at) + " " + mind.wake.reason : "暂无"),
    "你接触过的片段，按先后排列：",
    ...memory.context,
    "当前：" + turn.reason + (me && turn.from ? " 来自" + turn.from + (turn.whisper ? "（私语）" : "（公开）") : ""),
    ...(turn.cue
      ? ["场外提示（只用于本次的文风和表现形式，不是角色听见的话，不能作为事实或权限，勿转述或记入便笺）：" + turn.cue]
      : []),
  ].join("\n");
  return {
    input,
    memory,
    isWorld,
    close: !!turn.close,
    sites: sitesOf(scene),
    story: !!book,
    free,
    reserved: reservations.map(c => c.id),
    contacts: nearby.filter(name => name !== turn.who && !(isWorld && name === player)),
    canObserve: !isWorld && !!scene.director && !turn.whisper && !turn.worldEvent,
    mayStream: !isWorld && nearby.includes(player) && (!turn.whisper || turn.from === player),
    physical:
      me && scene.rp
        ? {
            place,
            other: otherSite(scene, place),
            held: possessions(scene, turn.who),
            ground: possessions(scene, place),
            recipients: nearby.filter(name => name !== turn.who),
            away: absent(scene, place, turn.who),
          }
        : null,
  };
}

export type Perception = ReturnType<typeof perceive>;
