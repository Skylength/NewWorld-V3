import { createRecallTool } from "../memory/recall-tool.js";
import { relevantMemories } from "../memory/relevance.js";
import { director, surroundings } from "./setting.js";
import { describe, type Entry } from "./world.js";

// References are positions in this candidate's append-only history. No copies
// of the facts, unselected continuations or other minds enter a subject's tool.
export function openMemory(
  worldId: string,
  who: string,
  history: Entry[],
  reason: string,
  carried: readonly number[],
  reused: readonly number[],
  budget = 11_000,
  actorId = who,
) {
  const visible = history.flatMap((entry, index) => {
    const known = who === director ? !entry.whisper && entry.to !== surroundings : entry.seen.includes(who);
    return known ? [{ index, entry, text: entry.text, time: entry.time }] : [];
  });
  const recent = visible.slice(-12);
  const older = visible.slice(0, -12);
  // A reroll needs the last search's hits even if the usual five slots
  // are full of more recent memories. Order the final prompt chronologically.
  const byIndex = new Map(visible.map(e => [e.index, e]));
  const refs = [...new Set([...reused, ...carried])]
    .map(i => byIndex.get(i))
    .filter(e => e !== undefined)
    .slice(0, 5);
  const query = [reason, ...recent.slice(-2).map(e => e.text)].join(" ");
  const selected = new Set<number>();
  let remaining = budget;
  const newest = recent.pop();
  const priority = [...(newest ? [newest] : []), ...refs, ...recent.reverse()];
  for (const hit of [...priority, ...relevantMemories(older, query, 5)]) {
    if (selected.has(hit.index)) continue;
    const size = JSON.stringify(describe(hit.entry)).length;
    if (size > remaining) continue;
    selected.add(hit.index);
    remaining -= size;
  }
  const loaded = refs.filter(e => selected.has(e.index)).map(e => e.index);
  const recalled: number[] = [];
  const context = visible.filter(e => selected.has(e.index)).map(e => describe(e.entry));
  if (selected.size === visible.length) return { context, loaded, recalled, tool: null };
  const remainingHistory = visible.filter(e => !selected.has(e.index));
  const tool = createRecallTool(
    { worldId, actorId },
    {
      async recall(scope, query, limit) {
        if (scope.worldId !== worldId || scope.actorId !== actorId) throw new Error("记忆作用域不匹配");
        return relevantMemories(remainingHistory, query, limit).map(e => {
          if (!recalled.includes(e.index)) recalled.push(e.index);
          // Expose local numbering only. Gaps must not reveal hidden exchanges.
          return { id: String(remainingHistory.indexOf(e)), text: describe(e.entry) };
        });
      },
    },
  );
  tool.description =
    who === director
      ? "只查当前未列出的公开旧事和自己给出的现场细节。不含私语、观察意图或私人便笺。"
      : "按关键词补查当前片段里没列出的个人旧事。已经给出的片段不会重复返回。";
  return { context, loaded, recalled, tool };
}

// Keep the beginning of long setting notes and the passages most relevant
// to this encounter. Never use another subject's private notes as the query.
export function excerpt(source: string, query: string, limit: number) {
  if (source.length <= limit) return source;
  const parts = source.match(/[^\n]{1,360}/gu)?.map((text, time) => ({ text, time })) ?? [];
  const chosen = new Set([parts[0], ...relevantMemories(parts, query, Math.ceil(limit / 300)), ...parts]);
  let left = limit;
  const selected = [];
  for (const p of chosen) {
    if (!p || p.text.length + 1 > left) continue;
    selected.push(p);
    left -= p.text.length + 1;
  }
  return selected
    .sort((a, b) => a.time - b.time)
    .map(x => x.text)
    .join("\n");
}
