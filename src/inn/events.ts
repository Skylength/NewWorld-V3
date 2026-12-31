import { director, key, type Item, type Place } from "./setting.js";
import { heroOf, sitesOf, thingsOf } from "./stories.js";
import type { Entry, Scene } from "./world.js";

export const events = ["arrive", "leave", "take", "drop", "give"] as const;
type EventName = (typeof events)[number];
export type Fact =
  | { event: "arrive" | "leave"; target: string }
  | { event: "take" | "drop" | "give"; target: Item; from: string; to: string };
type Interest = { event: EventName; target: string; place?: Place };
export type Watch = Interest | "key" | "return" | "departure" | { event: "none" };

export interface Letter {
  from: string;
  to: string;
  place: Place;
  text: string;
  time: number;
}

// Topic matches are wake-ups, never proof that a story condition is true.
// Only public utterances and settled physical events reach this boundary.
export function considerEntrance(scene: Scene, place: Place, cue: { speech: string } | { item: string }) {
  if (!scene.director || !scene.reserved?.length) return;
  let signal = "";
  const hit = scene.reserved.some(card => {
    if (!card.when || (card.place && card.place !== place)) return false;
    if ("item" in cue) return card.when.includes(cue.item);
    for (const match of card.when.matchAll(/“([^”\n]{2,40})”|「([^」\n]{2,40})」|"([^"\n]{2,40})"/g)) {
      const word = (match[1] ?? match[2] ?? match[3])!;
      if (cue.speech.includes(word)) {
        signal = word;
        return true;
      }
    }
    return false;
  });
  if (hit && !scene.queue.some(q => q.who === director && !q.close && (q.place ?? place) === place)) {
    scene.queue.push({
      who: director,
      place,
      ...(signal ? { announcement: signal } : {}),
      reason:
        "现场的新公开见闻可能涉及登场契机。按实际发生的事判断，传闻、假设或单纯提及不等于条件成立。若无事发生可沉默。",
    });
  }
}

// Normalize the single-room saves here, outside the model and the dispatcher.
export function interest(scene: Scene, watch: Watch | "none" | null | undefined): Interest | null {
  const player = heroOf(scene);
  if (!watch || watch === "none" || (typeof watch === "object" && watch.event === "none")) return null;
  if (watch === "key") return { event: "give", target: key };
  if (watch === "return" || watch === "departure")
    return { event: watch === "return" ? "arrive" : "leave", target: player };
  const { event, target, place } = watch;
  if (!events.includes(event) || (place && !sitesOf(scene).includes(place))) throw new Error("无法关注这类事件或地点");
  const valid =
    event === "arrive" || event === "leave"
      ? target === player || scene.people.some(p => p.name === target)
      : thingsOf(scene).some(i => i === target && (i === key || !!scene.rp));
  if (!valid) throw new Error("关注对象不属于本局");
  return watch;
}

// Only committed physical operations in the candidate call this function.
// Neither quotations, administrator corrections nor prose are parsed as facts.
export function dispatch(scene: Scene, entry: Entry, fact: Fact, place: Place) {
  for (const who of [...entry.seen, director]) {
    if (who === heroOf(scene)) continue;
    const mind = who === director ? scene.director : scene.people.find(p => p.name === who);
    if (!mind?.watch) continue;
    const match = interest(scene, mind.watch);
    if (!match || match.event !== fact.event || match.target !== fact.target || (match.place && match.place !== place))
      continue;
    mind.watch = null;
    if (mind.wake?.incidental) mind.wake = null;
    scene.queue.push({ who, place, reason: "你关注的事情发生了。" + entry.text });
  }
  if ("from" in fact) considerEntrance(scene, place, { item: fact.target });
}
