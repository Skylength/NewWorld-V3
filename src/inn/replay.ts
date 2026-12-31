import { LocalError } from "../local/http.js";
import { director } from "./setting.js";
import { heroOf } from "./stories.js";
import { applyChoice, mindOf, pending, type Choice, type Opportunity, type Step } from "./world.js";
import type { Frame, Version } from "./save.js";

// A frame is the accepted action plus references to facts actually looked up.
// Notes and read references are both candidate state, never global caches.
export function applyFrame(step: Step, turn: Opportunity, frame: Frame) {
  if (
    frame.who !== turn.who ||
    (frame.time !== undefined && frame.time !== step.scene.time) ||
    (frame.actorId && !step.scene.people.some(p => p.id === frame.actorId && p.name === turn.who))
  ) {
    throw new LocalError("无法还原原决定的主体或时刻，已保留原版本");
  }
  const choice = frame.choice;
  if (frame.replyOnly && "to" in choice && choice.to === turn.from) {
    const { to, ...reply } = choice;
    applyChoice(step, turn, reply);
  } else applyChoice(step, turn, choice);
  if (frame.read?.length) mindOf(step.scene, turn.who).read = frame.read;
}

export function reuseReads(
  original: Version | undefined,
  prefix: Frame[],
  who: string,
  time: number,
  commonLength: number,
  actorId?: string,
) {
  const previous = original?.decisions;
  const next = previous?.[prefix.length];
  if (
    !previous ||
    !next?.read?.length ||
    next.who !== who ||
    next.actorId !== actorId ||
    (next.time !== undefined && next.time !== time)
  )
    return [];
  if (
    !prefix.every((f, i) => {
      const prior = previous[i];
      return (
        prior?.who === f.who &&
        prior?.actorId === f.actorId &&
        (prior?.time === undefined || prior.time === f.time) &&
        JSON.stringify(f.choice) === JSON.stringify(prior?.choice)
      );
    })
  )
    return [];
  return next.read.filter(index => index >= 0 && index < commonLength);
}

// Reconstruct the prefix from its original decisions, not the old snapshot's memories.
// Each decision can publish at most one authored line, before any physical effects.
export function replaceReply(step: Step, last: Version, index: unknown, text: string) {
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0) throw new LocalError("请选择上一轮的回应");
  const player = heroOf(step.scene);
  const entry = last.events.filter(e => e.seen.includes(player))[index];
  if (!entry || !entry.by || entry.by === player || !last.decisions)
    throw new LocalError("只能修改上一轮可见的角色或环境回应");
  const offset = last.events.indexOf(entry);
  const prefix: Frame[] = [];
  for (const frame of last.decisions) {
    const choice = frame.choice;
    const turn = pending(step);
    if (!turn || step.events.length > offset) break;
    step.scene.queue.shift();
    // Silence, a private note or a reminder may consume a decision without
    // producing any event. Advance those frames before matching a line.
    if (step.events.length === offset && choice.text) {
      if (turn.who !== entry.by || step.scene.time !== entry.time || choice.text !== entry.text) break;
      const edited: Choice =
        turn.who === director
          ? { text }
          : {
              text,
              whisper: entry.whisper,
              ...("to" in choice || entry.to !== turn.from ? { to: entry.to } : {}),
            };
      const replacement = {
        choice: edited,
        who: turn.who,
        time: step.scene.time,
        ...(frame.actorId ? { actorId: frame.actorId } : {}),
        ...(frame.replyOnly ? { replyOnly: true } : {}),
      };
      applyFrame(step, turn, replacement);
      return [...prefix, replacement];
    }
    applyFrame(step, turn, frame);
    prefix.push(frame);
  }
  throw new LocalError("无法还原这句之前的进度，原版本已保留");
}

// Only the last decision may be paraphrased: nobody can have reacted to the
// wording yet. Earlier lines must use replaceReply and regenerate the suffix.
export function finalLine(version: Version) {
  const player = heroOf(version.scene);
  const frame = version.decisions?.at(-1);
  if (!frame?.choice.text || version.scene.until !== null) return;
  const entry = [...version.events].reverse().find(e => !!e.by && e.by !== player);
  if (
    !entry?.seen.includes(player) ||
    entry.text !== frame.choice.text ||
    entry.by !== frame.who ||
    (frame.time !== undefined && frame.time !== entry.time)
  )
    return;
  return entry;
}

export function changeWording(version: Version, text: string) {
  const line = finalLine(version);
  if (!line || !version.decisions) throw new LocalError("没有可换说法的末句");
  const last = version.decisions.at(-1)!;
  return {
    events: version.events.map(e => (e === line ? { ...e, text } : e)),
    decisions: [...version.decisions.slice(0, -1), { ...last, choice: { ...last.choice, text } }],
  };
}
