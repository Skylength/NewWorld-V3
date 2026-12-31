import type { PiModelRuntime } from "../agent/runtime.js";
import { decide, rephrase, startDecision } from "./agent.js";
import { perceive } from "./perception.js";
import { applyFrame, changeWording, reuseReads } from "./replay.js";
import type { Attempt, Frame, Version } from "./save.js";
import { heroOf } from "./stories.js";
import { formCharacter } from "./author.js";
import { interject, pending, type Entry, type Scene, type Step } from "./world.js";

export interface Active {
  run: Attempt;
  step: Step;
  controller: AbortController;
  preview: { name: string; text: string } | null;
  reroll: boolean;
  cut: boolean;
  cutPoint?: { scene: Scene; eventCount: number; decisionCount: number };
  choices: Frame[];
  wording?: Entry;
  editing: boolean;
}

interface Execution {
  worldId: string;
  past: Entry[];
  source: Version | undefined;
  modelFor: (who: string) => PiModelRuntime;
  checkpoint: () => void;
  elapsed: () => number;
}

// Only the candidate is writable. This loop cannot select a save or commit
// a version. The caller owns the transaction, including abort and rollback.
export async function runCandidate(
  active: Active,
  { worldId, past, source, modelFor, checkpoint, elapsed }: Execution,
) {
  const { controller, run, step } = active;
  const player = heroOf(step.scene);
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)]);
  const preview = (name: string, text: string) => {
    run.firstMs ??= elapsed();
    active.preview = { name, text };
  };
  if (active.wording && source) {
    const entry = active.wording;
    const d = startDecision({ who: entry.by, reason: "换说法，保留决定" }, entry.time);
    run.decisions.push(d);
    const local = AbortSignal.any([signal, AbortSignal.timeout(60_000)]);
    const text = await rephrase(modelFor(entry.by), entry, d, local, part => preview(d.who, part), checkpoint);
    local.throwIfAborted();
    d.answer = { text };
    const result = changeWording(source, text);
    step.events = result.events;
    active.choices = result.decisions;
    run.firstMs ??= elapsed();
    return;
  }
  for (;;) {
    // pending can advance the clock and consume the next reminder. A player
    // joining a conversation belongs at the last line they actually heard.
    const since = active.cutPoint?.eventCount ?? 0;
    if (
      !step.scene.queue.some(q => q.casting) &&
      step.events.slice(since).some(e => e.by && e.by !== player && e.seen.includes(player))
    ) {
      active.cutPoint = {
        scene: structuredClone(step.scene),
        eventCount: step.events.length,
        decisionCount: active.choices.length,
      };
    }
    const turn = pending(step);
    if (!turn) break;
    if (run.decisions.length >= 6 || run.decisions.filter(d => d.who === turn.who).length >= 2) break;
    signal.throwIfAborted();
    step.scene.queue.shift();
    const d = startDecision(turn, step.scene.time);
    const actorId = step.scene.people.find(p => p.name === turn.who)?.id;
    if (actorId) d.actorId = actorId;
    run.decisions.push(d);
    const runtime = modelFor(turn.who);
    const reuse = reuseReads(source, active.choices, turn.who, step.scene.time, past.length, actorId);
    const local = AbortSignal.any([signal, AbortSignal.timeout(60_000)]);
    try {
      if (turn.casting) {
        d.answer = await formCharacter(runtime, step.scene, turn.casting, d, local, checkpoint);
      } else {
        const view = perceive(worldId, step.scene, turn, past.concat(step.events), reuse);
        d.answer = await decide(runtime, view, d, local, part => preview(d.who, part), checkpoint);
      }
      local.throwIfAborted();
    } catch (err) {
      if (!active.cut || !active.cutPoint) throw err;
      step.scene = active.cutPoint.scene;
      step.events.length = active.cutPoint.eventCount;
      active.choices.length = active.cutPoint.decisionCount;
      interject(step);
      break;
    }
    active.preview = null;
    const before = step.events.length;
    const frame: Frame = { who: turn.who, time: d.time, choice: d.answer, ...(actorId ? { actorId } : {}) };
    if (d.recalled.length || reuse.length) frame.read = [...new Set([...d.recalled, ...(d.loaded ?? [])])].slice(0, 5);
    applyFrame(step, turn, frame);
    active.choices.push(frame);
    if (step.events.slice(before).some(e => e.seen.includes(player))) run.firstMs ??= elapsed();
  }
  if (!active.cut) signal.throwIfAborted();
}
