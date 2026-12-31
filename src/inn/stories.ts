import { randomUUID } from "node:crypto";
import { LocalError } from "../local/http.js";
import {
  director,
  everyone,
  hall,
  items,
  opening,
  pier,
  places,
  player,
  residents,
  surroundings,
  thoughts,
  vocabulary,
} from "./setting.js";
import type { Person, Scene } from "./world.js";

export const author = "人物创作";
export const maxCast = 10;
export interface Profile {
  name: string;
  role: string;
  description: string;
  self: string;
  secret?: string;
  aliases?: string[];
  references?: [number, number][];
}
export interface Reservation {
  id: string;
  source: string;
  when: string;
  place: string;
}
export interface Casting {
  place: string;
  source: string;
  origin: "玩家" | "天意";
  reserveId?: string;
  react: boolean;
  announcement?: string;
}
interface Site {
  name: string;
  description: string;
  aliases?: string[];
}
export interface Book {
  script: string;
  title: string;
  lore: string;
  hidden: string;
  hero: string;
  identity: string;
  privateBio: string;
  opening: string;
  sites: [Site, Site];
}
interface Story extends Book {
  cast: (Profile & { site: 0 | 1 })[];
  objects: [item: string, holder: string | 0 | 1][];
}

const cultivation: Story = {
  script: "cultivation",
  title: "问雪台",
  hero: "沈砚",
  lore: "九洲修真界，北地立宗皆以契为凭。凡人可拜山问道，炼气、筑基、金丹、元婴逐境修行。栖鹤宗每逢冬至开问雪台收徒，只问来历与心愿，验灵根须本人点头。山上欠凡人的债，同样入簿。今天是封山前最后一次开台。",
  hidden:
    "问雪台名册每年都会少掉一个人。有人在用入门名额抵一桩旧债，线索藏在百草庐收存的旧契上。给人物追查或放弃的空间。",
  identity: "一身旧青衫，袖口缝着自己的姓氏，手里攥着半枚玉符的年轻人。",
  privateBio:
    "你最后的记忆是地铁驶入隧道。再睁眼，雪落在手背上，耳边有人叫你沈砚。你看得见玉符上浮现的一行小字：此契已履行过一次。别人未必能看见。",
  opening:
    "雪上只有一行来时的脚印，到你站的地方便断了。点名的女修合上簿子，又重新翻开。\n“沈砚？你三年前就已经拜入我门下了。”\n台下有人在催她落印。山腰的百草庐升起一缕青烟，风里有很重的药味。",
  sites: [
    {
      name: "问雪台",
      aliases: ["山门", "石台"],
      description: "山门外的白石台，一张点名案，石阶通往百草庐。立在檐下便能避雪。",
    },
    { name: "百草庐", aliases: ["药庐"], description: "炉边晾着草药，墙上挂着一排封了蜡的药契。窗外石阶直通问雪台。" },
  ],
  cast: [
    {
      name: "贺照微",
      role: "值簿剑修",
      aliases: ["贺师姐", "贺仙师"],
      site: 0,
      description: "贺照微的食指按在名册上，剑穗上有片未化的霜。",
      self: "你主持今日点名，三年前你亲自替沈砚录过名，可他次日便失踪了。刚才你问了他为何又来。你想弄清此事，也怕让无辜的人背债。你用词简短，很不喜欢被人叫仙子。师父催你日落前封簿。",
    },
    {
      name: "温栩",
      role: "守炉医修",
      aliases: ["温先生", "温大夫"],
      site: 1,
      description: "温栩以竹夹拨动炉炭，右手有常年试药留下的烫痕。",
      self: "你掌管百草庐。三年前替一个戴着半枚玉符的年轻人疗过伤，当时他托你保管一张空白药契。你不能确定来者就是他。你正设法让无灵根的人也能留在山上学医，厌恶拿命数换前程的生意。",
    },
  ],
  objects: [
    ["半枚玉符", "hero"],
    ["入门名册", "贺照微"],
    ["旧药契", 1],
  ],
};
const dynasty: Story = {
  script: "dynasty",
  title: "雁回驿",
  hero: "裴安",
  lore: "架空王朝大晏，永熙九年。朔州水患，朝廷派人重核赈粮。雁回驿负责传递官文，驿丞须在午鼓前把粮册交往县仓。封缄损毁须由经手人共同具结。百姓可以击鼓陈情，担保者同受查问。此世无仙术。",
  hidden:
    "赈粮用的两种斗器容量不同。账上的数字能对上，领粮的人却常常不够吃。查账会影响驿丞、粮户和县衙的利益，不预定任何人的罪名。",
  identity: "手上沾墨，穿皂色短袍的驿站书手，腰间挂一枚木牌。",
  privateBio:
    "你在整理博物馆旧档时睡着了。醒来竟成了史料里一个同名的小吏，眼前这张封条正是你昨晚拼好的残件。你只记得它的背面曾写着一个死者的名字。",
  opening:
    "你从案上抬起头，烛油已经凝在袖口。门外是一群等着领粮的人。\n驿丞把两份数字一模一样的粮册推到你面前，一份盖了印，一份浸透了水。\n“裴安，昨夜最后一个碰过封条的是你。午鼓前，咱们往县仓送哪本？”",
  sites: [
    {
      name: "雁回驿",
      aliases: ["驿站", "驿馆"],
      description: "驿舍前堂兼作收文处，门外官道通向县仓，院里歇着一匹换班的马。",
    },
    { name: "县仓", aliases: ["粮仓", "仓场"], description: "仓门外有施粥棚、木斗和一面鼓。沿官道可回雁回驿。" },
  ],
  cast: [
    {
      name: "孟惜年",
      role: "驿丞",
      aliases: ["孟驿丞", "孟大人"],
      site: 0,
      description: "孟惜年捏着一截断开的封绳，眼底通红。",
      self: "你管着雁回驿十余口人的生计，早上亲眼看见两本粮册的数字相同，昨天夜里你借过裴安的印泥。你刚问裴安该送哪本。你不愿意让手下替上官顶罪，心里又怕误了递送期限。说话直来直去，不爱引经据典。",
    },
    {
      name: "罗十九",
      role: "验粮人",
      aliases: ["罗师傅"],
      site: 1,
      description: "罗十九蹲在秤旁拿小刀修一只木斗，袖口卷到肘上。",
      self: "你在县仓验粮，认得木匠留在斗底的暗记。昨天有粮户拿着一张足额的票，实际却只领到七成。你答应替她打听，但自己一家也靠这份差事生活。你喜欢让人亲眼看过再下结论。",
    },
  ],
  objects: [
    ["驿牌", "hero"],
    ["封缄粮册", "孟惜年"],
    ["旧木斗", 1],
  ],
};
const blank: Story = {
  script: "custom",
  title: "新旅程",
  hero: "来客",
  identity: "",
  privateBio: "",
  lore: "",
  hidden: "",
  opening: "",
  sites: [
    { name: "长街", description: "" },
    { name: "城门", description: "" },
  ],
  cast: [],
  objects: [],
};
const inn: Story = {
  script: "inn",
  title: "青石客栈",
  hero: player,
  identity: "留宿的旅客",
  privateBio: "",
  lore: "沿河有客栈和渡口，往来的商船在这里卸货。",
  hidden: "",
  opening: opening("你"),
  sites: [
    { name: hall, description: places[hall], aliases: vocabulary.places.客栈 },
    { name: pier, description: places[pier], aliases: vocabulary.places.渡口 },
  ],
  cast: residents.map(p => ({
    ...p,
    site: 0 as const,
    aliases: vocabulary.people[p.name as keyof typeof vocabulary.people],
  })),
  objects: [
    ["油纸伞", "hero"],
    ["大门钥匙", "林芷"],
    ["木匣", 1],
  ],
};

const available = (product: boolean) => (product ? [cultivation, dynasty, blank] : [inn, cultivation, dynasty, blank]);
export function scripts(product: boolean) {
  return available(product).map(({ cast, objects, ...book }) => book);
}

export function field(value: unknown, label: string, max: number, allowEmpty = false) {
  if (typeof value !== "string" || (!allowEmpty && !value.trim()) || value.length > max || value.includes("\0")) {
    throw new LocalError(label + (allowEmpty ? "最多" : "请填写 1 至 ") + max + " 个字符");
  }
  return value.trim();
}

export function labelOf(value: unknown, label: string) {
  const name = field(value, label, 24);
  if (
    /[,，、:：\r\n\t【】]/.test(name) ||
    [
      director,
      author,
      everyone,
      surroundings,
      thoughts,
      "你",
      "我",
      "他",
      "她",
      "对方",
      "大家",
      "各位",
      "__proto__",
      "constructor",
      "prototype",
    ].includes(name)
  ) {
    throw new LocalError(label + "不能使用分隔符或保留称谓");
  }
  return name;
}

function readSetting(data: Record<string, unknown>, old: Book) {
  return {
    lore: field(data.lore ?? old.lore, "公开世界观", 12000),
    hidden: field(data.hidden ?? old.hidden, "世界暗线", 4000, true),
    identity: field(data.identity ?? old.identity, "公开身份", 1000, true),
    privateBio: field(data.privateBio ?? old.privateBio, "私人来历", 8000, true),
  };
}

export function cardSource(value: unknown) {
  return field(value, "人物设定", 12000);
}

// The service commits these edits as a new base, keeping earlier transcripts and minds intact.
export function editStory(scene: Scene, data: Record<string, unknown>) {
  if (!scene.book || scene.until !== null) throw new LocalError("请先结束本轮推进");
  if (data.kind === "settings") {
    Object.assign(scene.book, readSetting(data, scene.book));
    return;
  }
  const reserved = scene.reserved!;
  if (data.kind === "reserve") {
    if (slots(scene) <= 0) throw new LocalError("本世界的 ANPC 名额已满");
    const place = field(data.place ?? "", "出场地点", 24, true);
    const when = field(data.when ?? "", "出场契机", 240, true);
    if (place && !sitesOf(scene).includes(place)) throw new LocalError("出场地点不在本世界");
    if (!place && !when) throw new LocalError("请指定一个地点或描述登场契机");
    reserved.push({ id: randomUUID(), source: cardSource(data.source), when, place });
    return;
  }
  if (data.kind === "release") {
    const index = reserved.findIndex(r => r.id === data.reserveId);
    if (index < 0) throw new LocalError("未找到该预留");
    reserved.splice(index, 1);
  }
}

export function buildStory(data: Record<string, unknown>, product: boolean) {
  const script = available(product).find(s => s.script === data.script);
  if (!script) throw new LocalError("请选择当前入口的剧本");
  const { cast, objects, ...template } = script;
  const book: Book = { ...structuredClone(template), ...readSetting(data, template) };
  book.hero = labelOf(data.hero ?? book.hero, "玩家称谓");
  const bindName = (s: string) => s.replaceAll(template.hero, () => book.hero);
  if (book.script === "custom") {
    book.title = field(data.title ?? book.title, "剧本名", 32);
    book.sites[0].name = labelOf(data.home ?? book.sites[0].name, "起始地点");
    book.sites[1].name = labelOf(data.other ?? book.sites[1].name, "第二地点");
    book.opening = field(data.opening ?? "", "开场", 2000, true) || "你来到" + book.sites[0].name + "。";
    if (new Set([book.hero, ...book.sites.map(s => s.name)]).size !== 3)
      throw new LocalError("称谓和两处地点需要互不相同");
  } else {
    const used = [
      ...cast.flatMap(p => [p.name, ...(p.aliases ?? [])]),
      ...book.sites.flatMap(p => [p.name, ...(p.aliases ?? [])]),
      ...objects.map(([item]) => item),
    ];
    if (used.includes(book.hero)) throw new LocalError("这个称谓已经被剧本占用，请另取一个");
    book.opening = bindName(book.opening);
    if (book.privateBio === template.privateBio) book.privateBio = bindName(book.privateBio);
  }
  const people: Person[] = cast.map(({ site, ...p }) => ({
    ...p,
    self: bindName(p.self),
    id: randomUUID(),
    origin: "剧本",
    atStart: site === 0,
    place: book.sites[site].name,
    journal: "",
    wake: null,
    contacts: cast
      .filter(other => other.site === site && other.name !== p.name)
      .map(other => other.name)
      .concat(site === 0 ? [book.hero] : []),
  }));
  const goods = Object.fromEntries(
    objects.map(([item, holder]) => [
      item,
      holder === "hero" ? book.hero : typeof holder === "number" ? book.sites[holder].name : holder,
    ]),
  );
  return { book, people, goods };
}

export const heroOf = (s: Scene) => s.book?.hero ?? player;
export const homeOf = (s: Scene) => s.book?.sites[0].name ?? hall;
export const secondOf = (s: Scene) => s.book?.sites[1].name ?? pier;
export const sitesOf = (s: Scene) => [homeOf(s), secondOf(s)];
export const otherSite = (s: Scene, place: string) => (place === homeOf(s) ? secondOf(s) : homeOf(s));
export const thingsOf = (s: Scene): readonly string[] => (s.book ? Object.keys(s.rp!.goods) : items);
export const publicPeople = (s: Scene) => s.people.filter(p => !s.book || p.contacts?.includes(heroOf(s)));
// A scheduled, not yet delivered world creation also owns its seat. A
// reservation already counts and cannot consume another seat while pending.
export const slots = (s: Scene) =>
  maxCast - s.people.length - (s.reserved?.length ?? 0) - s.queue.filter(q => q.casting && !q.casting.reserveId).length;

export function words(s: Scene) {
  if (!s.book) return vocabulary;
  const people = Object.fromEntries(publicPeople(s).map(p => [p.name, p.aliases ?? []]));
  const objects = Object.fromEntries(thingsOf(s).map(name => [name, []]));
  return { people, objects, places: Object.fromEntries(s.book.sites.map(site => [site.name, site.aliases ?? []])) };
}
