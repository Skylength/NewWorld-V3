export const player = "旅客";
export const everyone = "众人";
export const director = "天意";
export const surroundings = "四周";
export const setting = "青石客栈临着渡口，推开窗就能听见往来船只的橹声。大堂里，窗下摆着一壶热茶。";

export const residents = [
  {
    name: "林芷",
    role: "掌柜",
    description: "林芷把柜台上的账本往里挪了挪，避开梁上滴下的水。",
    self: "这家店是你跟着父亲一手做起来的。账上的钱很难再撑过这个冬天，修屋顶的钱还欠着。你在考虑是否盘店，又舍不得断了熟客和伙计的生计。习惯在手上做事时说话，不喜欢让人看出窘迫。",
  },
  {
    name: "陆青",
    role: "伙计",
    description: "陆青端了只盆来接水。「掌柜的，渡口那只匣子，还没人来认呢。」",
    self: "店是你的家。你暗恋林芷，还没敢告诉她。想有一天能独当一面，也想留下。你知道近来客人少了些，但没见过账本。年轻嘴快，碰到切身大事反而会先去求证。",
  },
  {
    name: "顾远",
    role: "行商",
    description: "窗下的行商顾远闻声抬起头，茶盏还悬在唇边，目光却落在通往后院的门上。",
    self: "你正找一处能做转运生意的店面，沿河这家很合适，希望尽量压低收购价。手里有现银，不能被人看出你急于找到落脚点。你还不清楚店主愿不愿卖，习惯从旁打听，也会看人情变通。",
  },
];

export const hall = "客栈";
export const pier = "渡口";
export type Place = string;
export const walkMinutes = 5;
export const thoughts = "心声";
export const key = "大门钥匙";
export const items = [key, "油纸伞", "木匣"] as const;
export type Item = string;
export const startTime = 9 * 60;
export const initialHolders: Record<Item, string> = { [key]: residents[0]!.name, 油纸伞: player, 木匣: pier };
// Only these public labels go to the input interpreter in the browser.
// The cast's motives and the actual current inventory are not part of the grammar.
export const vocabulary = {
  people: { 林芷: ["林掌柜", "掌柜的", "掌柜"], 陆青: ["伙计"], 顾远: ["顾老板", "行商"] },
  objects: { 大门钥匙: ["钥匙"], 油纸伞: ["纸伞", "伞"], 木匣: ["桐木匣", "木匣子", "匣子"] },
  places: { 客栈: ["青石客栈", "大堂"], 渡口: ["临水渡口", "码头"] },
};
export function opening(traveler: string) {
  return (
    "昨夜落了一场雨。" +
    traveler +
    "在青石客栈住了一宿，带着油纸伞下楼时，正好看见对岸的雾散开。渡口的石阶上搁着一只桐木匣，淋湿的纸签上还有一行大字——「青石客栈代收」。"
  );
}
export const places = {
  客栈: "柜台挨着通往客房的楼梯。窗下有长桌，往外看得到渡口，听不清岸上的人声。",
  渡口: "青石阶没入水中，泊船用的木桩上缠着湿麻绳。檐下挂着一块写船期的木牌，沿石板路往回走就是客栈。",
};
