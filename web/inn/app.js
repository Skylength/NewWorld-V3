import { creatorTools } from "./creator.js";
import { modelSettings } from "./models.js";
import { bindInput } from "./input.js";

const $ = id => document.getElementById(id);
const el = (tag, text, css) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (css) node.className = css;
  return node;
};
function button(text, click, css) {
  const node = el("button", text, css);
  node.type = "button";
  node.onclick = click;
  return node;
}
const clock = t =>
  `第${Math.floor(t / 1440) + 1}天 ${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
const seconds = ms => (ms / 1000).toFixed(1) + " 秒";
const cast = n => ["独行", "单人", "双人", "三人"][n] || n + "人";
let game,
  target,
  interpret,
  editing = false,
  busy = false,
  sending = null,
  timer,
  draft;
let editingReply = null;
const input = $("line"),
  story = $("story"),
  sheet = $("sheet"),
  panel = $("panel");
const privacy = $("private");
const looking = () => target === "四周";
const creation = creatorTools({ el, button, api, show, panel, submit, current: () => game });
const openModels = modelSettings({ el, button, api, show, panel, sheet, refresh });
$("welcomeModels").onclick = $("models").onclick = openModels;
$("creator").onclick = creation.manage;
const home = () => game.sites[0];
const awaySite = () => game.sites.find(p => p !== game.place);

async function api(path, payload) {
  const options = payload
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }
    : {};
  const response = await fetch("/api/" + path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "连接失败");
  return result;
}

function issue(message = "") {
  $("error").textContent = message;
  $("error").hidden = !message;
}

function storyText(text) {
  const p = el("p");
  for (const part of text.split(/(\*[^*\n]+\*|「[^」]*」|“[^”]*”)/g)) {
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) p.append(el("em", part.slice(1, -1)));
    else if (part.startsWith("「") || part.startsWith("“")) p.append(el("span", part, "dialogue"));
    else p.append(part);
  }
  return p;
}
function line(entry, index) {
  const { by, to, text, whisper, time } = entry;
  if (!by) {
    const notice = el("div", undefined, "notice");
    notice.append(
      el("small", clock(time)),
      el("span", text.startsWith(game.player) ? "你" + text.slice(game.player.length) : text),
    );
    return notice;
  }
  const privateNote = to === "心声";
  const type = by === game.player ? " mine" : by === "天意" ? " world" : "";
  const article = el("article", undefined, "line" + type + (privateNote ? " thought" : whisper ? " whisper" : ""));
  const heading = el("div", by === game.player ? "你" : by === "天意" ? "四周" : by, "who");
  const dest = to === game.player ? "你" : to;
  const channel = privateNote
    ? "心声 · 仅自己"
    : to === "四周"
      ? "观察与行动"
      : by === "天意" && to === game.player
        ? "近看 · 仅自己"
        : whisper
          ? "私语 · " + dest
          : to === game.player || to === "众人"
            ? ""
            : "对" + dest;
  heading.append(el("small", [channel, clock(time)].filter(Boolean).join("　")));
  if (index !== undefined && by !== game.player && game.turn?.editable) {
    const edit = button("改写", () => beginEdit({ index, entry }), "editReply");
    edit.setAttribute("aria-label", "改写" + by + "的回应");
    heading.append(edit);
  }
  article.append(heading, storyText(text));
  return article;
}

function describeAction(a) {
  switch (a.kind) {
    case "letter":
      return "给" + a.to + "留字条：" + a.text;
    case "listen":
      return "继续旁听";
    case "move":
      return "去" + a.to;
    case "take":
      return "拿起" + a.item;
    case "drop":
      return "放下" + a.item;
    case "give":
      return "把" + (a.item || "大门钥匙") + "交给" + a.to;
    case "wait":
      return (a.away ? "回房" : "等") + a.minutes + "分钟";
    case "think":
      return "【" + a.aside + "】";
    default:
      return a.text;
  }
}
const nearby = () => (editing && !editingReply ? game.turn.nearby : game.nearby);
function targets() {
  const people = game.people.filter(p => nearby().includes(p.name));
  if (people.length > 1) people.push({ name: "众人", description: "向所有在场者开口。" });
  if (game.director && !game.away) people.push({ name: "四周", description: "将尝试交给环境，旁人只看得见发生的事。" });
  $("people").replaceChildren(
    ...people.map(p => {
      const btn = button(p.name, () => {
        if (target === "四周" || p.name === "众人" || p.name === "四周") privacy.checked = false;
        target = p.name;
        controls();
        input.focus();
      });
      btn.dataset.name = p.name;
      btn.title = p.description;
      if (p.role) btn.append(el("small", p.role));
      return btn;
    }),
  );
  if (!people.length) $("people").append(el("span", game.away ? "暂时离场" : "四下无人", "empty"));
}
function previewAction() {
  if (editingReply) return { kind: "editReply" };
  const from = editing ? game.turn : game;
  const a = input.value.trim()
    ? interpret(input.value, {
        to: target,
        place: from.place,
        whisper: privacy.checked,
        nearby: nearby(),
        director: game.director,
        rp: game.rp,
      })
    : { kind: looking() ? "look" : "talk", to: target, whisper: privacy.checked, close: looking() && privacy.checked };
  if (a.kind === "wait" && a.away && from.place !== home()) return { error: "请先回" + home() + "再休息" };
  if (a.kind === "wait" && (!Number.isSafeInteger(a.minutes) || a.minutes < 1 || a.minutes > 4320)) {
    return { error: "一次可等 1 分钟到 3 天" };
  }
  if (a.kind === "move" && a.to === from.place) return { error: "你已经在" + a.to };
  const has = (name, item) => from.visibleThings.some(g => g.holder === name && g.items.includes(item));
  const take = a.pickup || (a.kind === "take" && a.item);
  if (take && !has(from.place, take)) return { error: from.place + "没有可以拿起的" + take };
  const held = a.gift || (["give", "drop"].includes(a.kind) && a.item);
  if (held && !has(game.player, held))
    return { error: held + "不在你手里，无法" + (a.kind === "drop" ? "放下" : "交给别人") };
  if ((a.kind === "give" || a.gift) && !from.nearby.includes(a.to)) return { error: a.to + "不在这里，无法交接" };
  return a;
}

function hint(a) {
  if (a.error) return a.error;
  const at = (editing ? game.turn : game).time;
  const thought = a.aside && a.kind !== "think" ? " · 心声已隐藏" : "";
  switch (a.kind) {
    case "editReply":
      return "替换此句及其后果，保留原版本";
    case "listen":
      return "把话头让给身旁的人 · 时间不变";
    case "move":
      return (
        (a.pickup ? "拿起" + a.pickup + " · " : "") + "前往" + a.to + " · " + clock(at + game.walkMinutes) + " 抵达"
      );
    case "wait":
      return (a.away ? "回房" : "等候") + "至 " + clock(at + a.minutes);
    case "give":
    case "take":
    case "drop":
      return "实际操作 · " + describeAction(a);
    case "think":
      return "只有你知道 · 不调用模型";
    case "letter":
      return "留在" + (editing ? game.turn.place : game.place) + " · " + a.to + "到这里才收到";
    case "look":
      return (
        (a.aloud
          ? "公开喊话 · 在场者能听见"
          : a.close
            ? "近看 · 细节只有你知道"
            : "意图不说出口，现场的变化可能被人察觉") + thought
      );
    case "talk":
      if (a.gift)
        return "公开交出" + a.gift + " · " + (a.whisper ? "只让" + a.to + "听见" : "对" + a.to + "说") + thought;
    default:
      return !a.to
        ? "这里没有人，可以换个地方"
        : (a.whisper ? "只让" + a.to + "听见" : "对" + a.to + "说 · 在场者能听到") + thought;
  }
}
function controls() {
  if (!game || game.welcome) return;
  const waiting = game.until !== null;
  const running = busy || !!game.active;
  const disabled = running || waiting;
  const a = previewAction();
  document.body.classList.toggle("busy", !!game.active);
  const caption = {
    listen: "旁听",
    letter: "留言",
    look: a.close ? "近看" : "观察",
    wait: a.away ? "回房" : "等候",
    think: "记下",
    move: "动身",
    take: "拿起",
    drop: "放下",
    give: "交给",
  };
  $("send").hidden = !!game.active;
  $("send").disabled = disabled || !input.value.trim() || !!a.error;
  $("send").textContent = editing ? "保存新版" : a.gift ? "交给" : caption[a.kind] || "发送";
  $("cancel").hidden = !game.active;
  $("cut").hidden = !game.active?.canInterject;
  $("cancel").disabled = $("cut").disabled = busy;
  input.disabled = disabled;
  $("wait").disabled = disabled || editing;
  $("wait").lastChild.textContent = game.place !== home() ? "等候" : game.story ? "旁听 / 独处" : "旁听 / 回房";
  $("travel").disabled = $("belongings").disabled = $("pickup").disabled = disabled || editing;
  $("give").hidden = !game.hasKey || game.rp;
  $("give").disabled = disabled || editing;
  $("saves").disabled = $("review").disabled = $("journal").disabled = running || editing;
  $("help").disabled = running;
  $("creator").hidden = !game.story;
  $("creator").disabled = disabled || editing;
  $("models").disabled = running || editing;
  $("edit").hidden = game.turn?.action.kind === "cast";
  $("versions").hidden = !game.turn || disabled || editing;
  $("roll").hidden = !game.turn?.regenerate;
  $("rephrase").hidden = !game.turn?.canRephrase;
  $("prev").disabled = game.selected < 1;
  $("next").disabled = game.selected >= game.count - 1;
  for (const id of ["prev", "next", "page"]) $(id).hidden = game.count <= 1;
  $("page").textContent = `${game.selected + 1} / ${game.count}`;
  $("branch").textContent =
    { edited: "改写回应", adjusted: "主人调整", interjected: "已接话", rephrased: "仅换措辞" }[game.turn?.variant] ||
    "";
  $("editing").hidden = !editing;
  $("paused").hidden = !waiting || running;
  $("pausedNote").textContent = waiting
    ? "已保存到 " + clock(game.time) + (game.until > game.time ? "，目标为 " + clock(game.until) : "，还有未完的回应")
    : "";
  $("discard").disabled = running;
  for (const option of $("people").querySelectorAll("button")) {
    option.disabled = disabled || !!editingReply;
    option.setAttribute(
      "aria-pressed",
      String(
        a.kind === "talk"
          ? a.to.split("、").includes(option.dataset.name)
          : option.dataset.name === (a.kind === "look" ? "四周" : target),
      ),
    );
  }
  for (const edit of $("latest").querySelectorAll(".editReply")) edit.hidden = disabled || editing;
  const implicit = !!(a.whisper || a.close) && !privacy.checked;
  const recipient = a.kind === "talk" ? a.to : a.kind === "look" ? "四周" : target;
  privacy.disabled =
    disabled || !!editingReply || implicit || !recipient || recipient === "众人" || recipient.includes("、");
  $("privateLabel").textContent = recipient === "四周" ? "近看" : "私语";
  privacy.parentElement.classList.toggle("implicit", implicit);
  privacy.parentElement.title = implicit ? "文字已指定接收范围，可编辑输入来修改" : "";
  $("audience").textContent = game.active
    ? "撤销后回到此前保存的进度"
    : waiting
      ? "暂停期间，时间停在这里。"
      : hint(a) + (a.cue && !a.error ? " · 含本轮场外提示" : "");
  $("audience").classList.toggle("warning", !!a.error);
  input.placeholder = !target
    ? "写下心声，或去另一处看看…"
    : looking()
      ? "描述你想观察的地方或想试的事…"
      : privacy.checked
        ? `只对${target}轻声说…`
        : game.story || game.turn
          ? `对${target}说话，或写下你的动作…`
          : "林掌柜，那只木匣是你们店里的货吗？";
}

function fitDraft() {
  if (!input.offsetWidth) return;
  const follow = story.scrollHeight - story.scrollTop - story.clientHeight < 36;
  input.rows = window.innerHeight <= 550 ? 1 : 2;
  input.style.height = "auto";
  input.style.height = input.scrollHeight + "px";
  if (follow) story.scrollTop = story.scrollHeight;
  updateEnd();
}
window.addEventListener("resize", fitDraft);

function sceneBar() {
  const view = game.active || game;
  const atPier = view.place !== home();
  $("scene").classList.toggle("pier", atPier && !game.story);
  const hour = Math.floor(view.time / 60) % 24;
  $("scene").classList.toggle("evening", hour >= 18 || hour < 6);
  $("locale").textContent = game.story ? view.place : atPier ? "临水渡口" : "青石客栈";
  $("time").textContent = clock(view.time);
  $("place").textContent = view.destination
    ? "途中"
    : game.story
      ? view.away
        ? "独处"
        : game.player
      : view.away
        ? "楼上客房"
        : atPier
          ? "石阶旁"
          : "大堂";
  $("sceneBar").hidden = !game.rp || view.away;
  $("travel").textContent = (atPier ? "回" : "去") + awaySite() + " ↗";
  $("travel").title = "步行 " + game.walkMinutes + " 分钟";
  const mine = view.visibleThings.find(t => t.holder === game.player)?.items || [];
  $("belongings").textContent = "随身 · " + (mine.length ? mine.join("、") : "空");
  const loose = view.visibleThings.find(t => t.holder === view.place)?.items || [];
  $("pickup").hidden = !loose.length;
  $("pickup").textContent = loose.length === 1 ? "拿起" + loose[0] : "现场 · " + loose.length + " 件";
  $("pickup").onclick = () => (loose.length === 1 ? submit({ kind: "take", item: loose[0] }) : showThings());
  $("condition").textContent = view.condition || "";
  $("surroundings").hidden = !view.condition;
}

function render(view, force = false) {
  const changed = view.id !== game?.id;
  const modelsChanged = view.modelVersion !== game?.modelVersion;
  if (changed || modelsChanged) {
    $("welcomeModels").textContent = view.model ? "模型设置" : "配置模型";
    $("models").title = $("welcomeModels").title = view.model ? "当前人物模型 · " + view.model : "尚未设置模型";
  }
  if (changed) {
    $("welcome").hidden = !view.welcome;
    document.querySelector("header").hidden = !!view.welcome;
    document.querySelector("main").hidden = !!view.welcome;
    document.body.dataset.script = view.script || "";
    document.title = view.story ? view.story + " · 新世界" : view.product ? "新世界 · NewWorld" : "青石客栈 · 开发";
    creation.clearDraft();
    if (view.welcome) creation.choose($("choices"));
  }
  if (view.welcome) {
    game = view;
    return;
  }
  const refreshStory = changed || game.revision !== view.revision;
  const follow = force || changed || story.scrollHeight - story.scrollTop - story.clientHeight < 96;
  const prior = game;
  game = view;
  const active = game.active;
  if (refreshStory || active || prior?.active) sceneBar();
  const finished = sending && game.lastRun?.id === sending && !active && !game.lastRun.error;
  const pendingDraft =
    editing && finished
      ? draft
      : !editing && !sending && !changed && input.value
        ? { text: input.value, target, whisper: privacy.checked }
        : null;
  if (changed) {
    input.value = "";
    sending = null;
    privacy.checked = false;
    $("openingTitle").textContent = game.story ? "初醒 · " + game.sites[0] : game.rp ? "雨过初晴" : "初到客栈";
    $("intro").replaceChildren(
      document.createTextNode(game.setting),
      ...game.people.filter(p => !game.story || p.atStart).map(p => el("span", p.description, "resident")),
    );
    $("mode").textContent = game.story || (game.director ? "天意" : "纯人物");
  }
  if (refreshStory) {
    interpret = bindInput(game.vocabulary);
    if (game.turn?.action.kind === "cast" && !game.lastRun?.error) creation.clearDraft();
    if (editing && sending !== game.lastRun?.id) {
      input.value = "";
      issue("进度已切换，已退出改写。");
    }
    editing = false;
    editingReply = null;
    if (changed || prior.place !== game.place || prior.away !== game.away) {
      $("surroundings").open = false;
      privacy.checked = false;
    }
    if (target !== game.focus || game.turn?.action.kind !== "talk") privacy.checked = false;
    target = game.focus;
    if (!target || target === "众人" || looking()) privacy.checked = false;
    targets();
    if (pendingDraft?.text) {
      input.value = pendingDraft.text;
      target = pendingDraft.target;
      privacy.checked = pendingDraft.whisper;
    }
    // Only the latest group is editable. Earlier lines need to be appended once.
    if (changed || prior.events.length > game.events.length) $("past").replaceChildren();
    $("past").append(...game.events.slice($("past").childElementCount).map(e => line(e)));
    $("latest").replaceChildren(...game.latest.map((e, i) => line(e, i)));
    if (game.turn?.action.kind === "cast" && !game.latest.length) {
      $("latest").append(el("div", "人物已在另一处开始生活。你们尚未相遇。", "notice"));
    }
    if (game.talk && !game.latest.some(e => e.by !== game.player) && game.until === null) {
      $("latest").append(el("div", game.talk.kind === "look" ? "四周暂时没有新的动静。" : "一时无人应声。", "notice"));
    }
  }
  if (!active && sending && game.lastRun?.id === sending) {
    if (!game.lastRun.error && !pendingDraft?.text) input.value = "";
    if (!matchMedia("(pointer: coarse)").matches && !sheet.open)
      requestAnimationFrame(() => input.focus({ preventScroll: true }));
    sending = null;
  }
  $("latest").hidden = !!active?.reroll;
  $("preview").replaceChildren();
  if (active) {
    $("preview").append(...active.events.map(e => line(e)));
    if (active.preview)
      $("preview").append(
        line({ by: active.preview.name, text: active.preview.text, to: game.player, time: active.time }),
      );
  }
  $("saved").textContent = (game.title || cast(game.people.length)) + (active ? " · 进行中" : " · 已存档");
  $("saved").title = game.title || "";
  $("progress").hidden = !active;
  if (active)
    $("progress").textContent = active.casting
      ? "正在形成人物档案…"
      : active.canInterject
        ? "可接在 " + clock(active.cutTime) + " 的回应后开口。"
        : active.reroll
          ? "正在演绎另一种可能，原版本已保留…"
          : active.time > game.time
            ? clock(active.time) + " · 时间正在推进…"
            : "故事正在继续…";
  const r = active || (game.lastRun?.error ? game.lastRun : game.selectedRun || game.lastRun);
  $("status").title = r
    ? (r.error ? "本次未完成" : "当前版本") +
      " · 人物 " +
      (r.requests - r.worldRequests - (r.authorRequests || 0)) +
      " 次 · 天意 " +
      r.worldRequests +
      " 次 · 创作 " +
      (r.authorRequests || 0) +
      " 次"
    : "";
  $("status").textContent = active
    ? `${r.requests} 次请求 · ${Math.floor(r.durationMs / 1000)} 秒`
    : r
      ? r.requests
        ? `${r.requests} 次请求 · ${seconds(r.durationMs)}`
        : "本次未调用模型"
      : "【 】内只给自己看";
  if (changed || modelsChanged || refreshStory || active || prior?.active || !game.model || r?.error) {
    issue(
      !game.model ? "未设置模型，请打开「模型」填写服务地址和密钥。" : modelsChanged && !changed ? "" : r?.error || "",
    );
  }
  controls();
  if (refreshStory || (prior?.active && !active)) fitDraft();
  if (follow) story.scrollTop = !game.turn && !game.events.length && !active ? 0 : story.scrollHeight;
  updateEnd();
}

function updateEnd() {
  $("toEnd").hidden = !game?.turn || story.scrollHeight - story.scrollTop - story.clientHeight < 140;
}
story.onscroll = updateEnd;
$("toEnd").onclick = () => {
  story.scrollTop = story.scrollHeight;
};
function poll() {
  clearTimeout(timer);
  timer = setTimeout(refresh, game?.active ? 220 : 4000);
}

let generation = 0;
async function refresh() {
  const id = ++generation;
  try {
    const update = await api(game ? "state?known=" + game.id + "." + game.revision : "state");
    const data = update.partial ? { ...game, ...update } : update;
    if (generation === id && !busy) {
      if (
        !game ||
        game.active ||
        data.active ||
        game.id !== data.id ||
        game.revision !== data.revision ||
        game.modelVersion !== data.modelVersion ||
        data.lastRun?.id !== game.lastRun?.id
      )
        render(data);
      if ($("saved").textContent === "连接中断") {
        issue();
        render(data);
      }
    }
  } catch (err) {
    $("saved").textContent = "连接中断";
    issue("无法读取当前进度，正在重新连接。");
    if (!game) {
      $("welcome").hidden = false;
      $("choices").textContent = err.message;
    }
  } finally {
    if (generation === id) poll();
  }
}

async function submit(action, fromInput = false, ownerForm = false) {
  if (busy || game.active) {
    if (ownerForm) throw Error("请等当前行动结束后再保存。");
    return;
  }
  clearTimeout(timer);
  generation++;
  const commandId = crypto.randomUUID();
  if (fromInput) sending = commandId;
  busy = true;
  issue();
  controls();
  if (!ownerForm) sheet.close();
  try {
    const data = await api("act", { ...action, worldId: game.id, revision: game.revision, commandId });
    if (ownerForm) sheet.close();
    if (action.kind === "reserve") creation.clearDraft();
    // A zero-request action can already be committed. Size the story with
    // version controls visible before following the latest line.
    busy = false;
    render(data, true);
  } catch (error) {
    if (ownerForm) throw error;
    issue(error.message);
    if (sending === commandId) sending = null;
  } finally {
    busy = false;
    controls();
    poll();
  }
}

function show(title, wide = false) {
  panel.replaceChildren();
  $("sheetTitle").textContent = title;
  sheet.classList.toggle("wide", wide);
  sheet.showModal();
  sheet.scrollTop = 0;
}
$("close").onclick = () => sheet.close();
sheet.onclick = e => {
  const box = sheet.getBoundingClientRect();
  if (
    e.target === sheet &&
    (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
  )
    sheet.close();
};
$("saves").onclick = async () => {
  show("存档与开局");
  const current = el("form", undefined, "row nameRow");
  const name = el("input");
  name.type = "text";
  name.maxLength = 32;
  name.value = game.title;
  name.placeholder = "给当前旅程取个名字…";
  name.setAttribute("aria-label", "当前旅程名称");
  const save = el("button", "保存名称", "outlined");
  save.disabled = true;
  name.oninput = () => {
    save.disabled = name.value.trim() === game.title;
  };
  current.onsubmit = e => {
    e.preventDefault();
    if (!save.disabled) submit({ kind: "rename", title: name.value.trim() });
  };
  current.append(name, save);
  const currentHead = el("div", undefined, "currentHead");
  currentHead.append(el("h3", "当前旅程"));
  if (game.rp && game.objects.length) currentHead.append(button("主人调整物品", showAdjust, "ownerLink"));
  panel.append(currentHead, current);
  panel.append(el("h3", "另开新局"));
  const actions = el("div", undefined, "row openings");
  if (game.product) {
    actions.classList.remove("openings");
    actions.append(button("选择剧本或自创世界", creation.openings, "primary"));
    panel.append(actions, el("h3", "继续旅程"));
  } else {
    const mode = el("label", "新局开启天意", "worldCheck");
    const check = el("input");
    check.type = "checkbox";
    check.checked = true;
    mode.prepend(check);
    for (const n of [1, 2, 3])
      actions.append(
        button("新开" + cast(n) + "局", () => submit({ kind: "new", count: n, director: check.checked }), "outlined"),
      );
    panel.append(
      mode,
      el("p", "天意会回应观察、推动环境变化。取消勾选可体验纯人物局。"),
      actions,
      el("p", "单人见林芷，双人加入陆青，三人再加入顾远。新开局不会覆盖旧旅程。"),
      button("开发用剧本", creation.openings, "outlined"),
      el("h3", "继续旅程"),
    );
  }
  try {
    const saves = await api("saves");
    if (!sheet.open || !panel.contains(actions)) return;
    for (const s of saves) {
      const title =
        (s.script
          ? s.title === s.script
            ? ""
            : s.script + " · "
          : cast(s.count) + (s.director ? " · 天意" : " · 纯人物") + " · ") +
        (s.place || "旧版大堂") +
        " · " +
        clock(s.time) +
        (s.paused ? " · 暂停" : "");
      const item = button("", () => submit({ kind: "load", id: s.id }), "save");
      const summary = el("span");
      if (s.title) summary.append(el("strong", s.title));
      summary.append(el("span", title));
      item.append(summary);
      const date = new Date(s.updatedAt);
      const updated = date.toLocaleString("zh-CN", { hour12: false });
      const stamp = el("small", (s.id === game.id ? "当前 · " : "") + updated);
      item.append(stamp);
      item.disabled = s.id === game.id;
      panel.append(item);
    }
  } catch (error) {
    panel.append(el("p", error.message));
  }
};
$("wait").onclick = () => {
  show("让时间过去");
  const period = el("select");
  period.setAttribute("aria-label", "等待时长");
  for (const [time, label] of [
    [15, "一刻钟"],
    [60, "一小时"],
    [180, "三小时"],
    [720, "半天"],
    [1440, "一天"],
    [4320, "三天"],
  ]) {
    period.add(new Option(label, String(time), false, time === 60));
  }
  const buttons = el("div", undefined, "row");
  if (game.nearby.length) panel.append(button("让他们接着说 · 时间不变", () => submit({ kind: "listen" }), "outlined"));
  for (const away of game.place === home() ? [false, true] : [false])
    buttons.append(
      button(
        away ? (game.story ? "暂时独处" : "回房后再下楼") : "留在" + game.place + "等候",
        () => submit({ kind: "wait", minutes: Number(period.value), away }),
        away ? "outlined" : "primary",
      ),
    );
  panel.append(
    el("p", "等候时能听到现场的公开交谈。暂时独处时，你只能在回来后向他人询问这段时间的事。"),
    period,
    buttons,
    el("p", "人物可以联系别人、各忙各的，或选择沉默。若有未完的回应，进度会暂停供你继续。"),
  );
};
$("give").onclick = () => {
  show("交出大门钥匙");
  const row = el("div", undefined, "row");
  game.nearby.forEach(name => row.append(button("交给" + name, () => submit({ kind: "give", to: name }), "outlined")));
  panel.append(el("p", "客栈的大门钥匙只有一把。交接会被大堂里的人看见，不涉及店铺产权。"), row);
};

function showThings() {
  show("随身与现场");
  const groups = game.visibleThings;
  const mine = groups.find(t => t.holder === game.player)?.items || [];
  const loose = groups.find(t => t.holder === game.place)?.items || [];
  panel.append(el("p", "交出物品会留下公开的交接记录，接到的人可以自行回应。"));
  for (const item of mine) {
    panel.append(el("h3", item + "　·　随身"));
    const row = el("div", undefined, "row");
    for (const to of game.nearby) row.append(button("交给" + to, () => submit({ kind: "give", item, to }), "outlined"));
    row.append(button("放在" + game.place, () => submit({ kind: "drop", item }), "outlined"));
    panel.append(row);
  }
  if (!mine.length) panel.append(el("p", "你没有随身物品。"));
  if (loose.length) {
    panel.append(el("h3", game.place + "里的物品"));
    for (const item of loose) panel.append(button("拿起" + item, () => submit({ kind: "take", item }), "outlined"));
  }
  const others = groups.filter(t => t.holder !== game.place && t.holder !== game.player);
  if (others.length) panel.append(el("h3", "在场的人"));
  for (const { holder, items } of others) panel.append(el("p", holder + "　·　" + items.join("、")));
}
function showAdjust() {
  sheet.close();
  show("以主人身份调整");
  panel.append(el("p", "直接改变一件物品的所在，不推进时间或调用模型。掌有物品的人会察觉变化，过去的交谈不改写。"));
  panel.append(
    el("p", game.turn ? "这会多出一个保留调整的版本。重新生成将从本轮最初的起点演绎。" : "开局调整直接写入当前起点。"),
  );
  const item = el("select"),
    to = el("select");
  item.setAttribute("aria-label", "调整哪件物品");
  to.setAttribute("aria-label", "调整到哪里");
  for (const name of game.objects) item.add(new Option(name, name));
  for (const name of [game.player, ...game.people.map(p => p.name), ...game.sites])
    to.add(new Option(name === game.player ? "我" : name, name));
  const row = el("div", undefined, "row");
  const ok = button("应用调整", () => submit({ kind: "adjust", item: item.value, to: to.value }), "primary");
  ok.disabled = game.until !== null;
  row.append(item, el("span", "移交至"), to, ok);
  panel.append(row);
  if (ok.disabled) panel.append(el("p", "等当前推进结束后再调整。"));
}
$("belongings").onclick = showThings;
$("travel").onclick = () => {
  const to = awaySite();
  show("前往" + to);
  panel.append(
    el(
      "p",
      "从" +
        game.place +
        "前往" +
        to +
        "。" +
        "步行需要 " +
        game.walkMinutes +
        " 分钟，约在 " +
        clock(game.time + game.walkMinutes) +
        " 抵达。",
    ),
    button("动身", () => submit({ kind: "move", to }), "primary"),
  );
};

$("help").onclick = () => {
  show("怎样在这里生活");
  const who = game.people[0]?.name || "对方";
  const help = [
    ...(game.story
      ? [["世界创作", "在「创作」里查看或修改设定。选择「创作人物」可粘贴自然语言角色卡，安排立即、异地或未来创建。"]]
      : []),
    ["交谈与动作", "点名字，或在开头点名交谈。用 *放下茶盏* 标出动作。说想做一件事不代表已经做成。"],
    ["私语与心声", "勾选私语，或写「我低声对" + who + "说……」。放进【】的心声只有自己可见，可以和说出口的话写在一起。"],
    ...(game.rp
      ? [["留字条", "给不在场的人写「给" + who + "留字条：一刻钟后见」。字条留在原地，已见过的收件人到这里才会收到。"]]
      : []),
    [
      "场外提示",
      "在交谈或观察里加上（演绎：只写一句对白）。它只交给这次直接回应的模型，不作为台词或见闻。改写输入时也能用。",
    ],
    ...(game.director
      ? [
          [
            "观察与尝试",
            "点“四周”可观察现场、寻找重要人物。写「我高声喊道……」会向周围公开喊话。勾选“近看”，细节就只有你知道。",
          ],
        ]
      : []),
    ...(game.rp
      ? [
          [
            "出门与物品",
            "能写「我去" +
              awaySite() +
              "」，也能点上方地点和随身栏。交接须双方同在场、物品在手。交接公开，私语只有收件人听见。",
          ],
        ]
      : []),
    [
      "时间与插话",
      "写「我静静地听他们交谈」把话头让出去，或写「旁听一刻钟」「等5分钟」或在" +
        home() +
        "写「我独处三小时」。多人接话时，点“我来接话”保留说完的部分。“撤销本次”会撤回本次全部进度。",
    ],
    [
      "重演",
      "只改上一轮。“换个说法”保留行动和笔记，只改最后一句措辞。“重演整轮”会从头做决定。手动改某句回应会撤回该句的行动和笔记，后面的人重新决定。用箭头或在末轮左右滑动切换版本。",
    ],
    [
      "见闻和存档",
      "见闻只找得到你经历过的事。进度自动保存。可以在“存档”里给旅程起名，名字不会告诉人物。“复盘”会剧透。",
    ],
  ];
  for (const [title, text] of help) panel.append(el("h3", title), el("p", text));
};

$("journal").onclick = () => {
  show("我的见闻");
  const search = el("input", undefined, "search");
  search.type = "search";
  search.placeholder = "在我的见闻中找名字、地点或旧话…";
  search.setAttribute("aria-label", "查找见闻");
  const rows = el("div");
  const events = game.events.concat(game.latest);
  const nodes = [...$("past").children, ...$("latest").children];
  const draw = () => {
    rows.replaceChildren();
    let count = 0;
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      const name = e.by === "天意" ? "四周" : e.by === game.player ? "你" : e.by || "行迹";
      const title = [clock(e.time), e.place, name, e.to === "心声" ? "心声" : e.whisper ? "私语" : ""]
        .filter(Boolean)
        .join(" · ");
      if (!(title + e.text + e.to).includes(search.value.trim())) continue;
      const jump = button(
        "",
        () => {
          sheet.close();
          nodes[i].scrollIntoView({ block: "center" });
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
            nodes[i].animate([{ backgroundColor: "#f0dfbd" }, { backgroundColor: "transparent" }], { duration: 1250 });
          }
        },
        "journalEntry",
      );
      jump.append(el("small", title), el("span", e.text));
      rows.append(jump);
      count++;
    }
    if (!count) rows.append(el("p", events.length ? "没找到这段见闻。" : "刚刚抵达，你的故事会记在这里。"));
  };
  panel.append(search, rows);
  search.oninput = draw;
  draw();
  search.focus();
};

function detail(parent, label, body) {
  const group = el("details");
  group.append(el("summary", label));
  if (body) group.append(el("pre", body));
  parent.append(group);
  return group;
}

$("review").onclick = async () => {
  show("复盘 · 存档主人视角", true);
  const note = el("p", "此处含私人笔记和你离场时的见闻。复盘不会让人物获得新记忆。");
  panel.append(note);
  try {
    const { scene, events, runs, selectedRunId } = await api("review");
    if (!panel.contains(note)) return;
    panel.append(el("h3", clock(scene.time) + (scene.key ? " · 钥匙所在为" + scene.key : "")));
    if (scene.rp)
      panel.append(
        el(
          "p",
          Object.entries(scene.rp.goods)
            .map(([item, to]) => item + " · " + to)
            .join("　"),
        ),
      );
    const world = scene.director;
    const watch = w =>
      typeof w === "string"
        ? { key: "钥匙交接", departure: "旅客离开", return: "旅客抵达" }[w]
        : w
          ? [w.place, w.target, { arrive: "抵达", leave: "离开", take: "被拿起", give: "交接", drop: "放下" }[w.event]]
              .filter(Boolean)
              .join(" · ")
          : "无";
    const reminders = mind => [
      "预约：" + (mind.wake && !mind.wake.incidental ? clock(mind.wake.at) + " " + mind.wake.reason : "无"),
      "关注：" + watch(mind.watch),
    ];
    if (world)
      detail(
        panel,
        "天意 · 现状与打算",
        [
          home() + " · " + (world.condition || "如常"),
          ...(scene.rp ? [game.sites[1] + " · " + (world.pierCondition || "如常")] : []),
          "便笺：" + (world.journal || "空"),
          ...reminders(world),
        ].join("\n\n"),
      );
    for (const p of scene.people)
      detail(
        panel,
        p.name + " · " + p.role + "的私人笔记",
        [
          p.self,
          p.walk ? "正前往" + p.walk.to + " · " + clock(p.walk.at) + " 抵达" : "所在 · " + (p.place || home()),
          "便笺：" + (p.journal || "空"),
          ...reminders(p),
        ].join("\n\n"),
      );
    const records = detail(panel, `当前版本的见闻 · ${events.length} 条`);
    for (const e of events) {
      const kind =
        e.to === "四周"
          ? "观察意图"
          : e.to === "心声"
            ? "心声"
            : e.by === "天意" && e.to !== "众人"
              ? "近看"
              : e.whisper
                ? "私语给" + e.to
                : "现场";
      records.append(
        el(
          "p",
          [clock(e.time), e.place, e.by, kind, "见证者：" + e.seen.join("、")].filter(Boolean).join(" · ") +
            "\n" +
            e.text,
        ),
      );
    }
    panel.append(el("h3", "运行记录"), el("p", "保留最近 50 次运行，含未选版本与失败尝试。耗时由服务端记录。"));
    for (const run of runs.reverse()) {
      const sum = run.decisions.reduce((a, d) => a + d.requests, 0);
      const state = { completed: "完成", failed: "失败", cancelled: "已取消", paused: "暂停", running: "进行中" }[
        run.status
      ];
      const worldCalls = run.decisions.reduce((n, d) => n + (d.who === "天意" ? d.requests : 0), 0);
      const authors = run.decisions.reduce((n, d) => n + (d.who === "人物创作" ? d.requests : 0), 0);
      const info = detail(
        panel,
        `${run.id === selectedRunId ? "当前 · " : ""}${new Date(run.started).toLocaleTimeString("zh-CN")} · ${state} · 人物 ${sum - worldCalls - authors} 次 · 天意 ${worldCalls} 次 · 创作 ${authors} 次 · ${seconds(run.durationMs)}`,
      );
      info.append(
        el("p", run.error || (run.firstMs === null ? "无可见人物输出" : "首段可见输出 " + seconds(run.firstMs))),
      );
      for (const d of run.decisions) {
        const label = `${clock(d.time)} ${d.who} · ${d.requests} 次请求 · ${d.tools.join("、") || "直接回应"} · ${seconds(d.durationMs)}`;
        detail(
          info,
          label,
          [
            (d.model ?? run.model) + " · " + d.trigger,
            ...(d.outputLimit ? ["温度 " + (d.temperature ?? "服务默认") + " · 输出上限 " + d.outputLimit] : []),
            `Token　输入 ${d.inputTokens ?? "未知"}　输出 ${d.outputTokens ?? "未知"}　缓存读取 ${d.cacheRead ?? "未知"}`,
            d.input,
            "选择\n" + (d.answer ? JSON.stringify(d.answer, null, 2) : "未完成"),
          ].join("\n\n"),
        );
      }
    }
  } catch (error) {
    panel.append(el("p", error.message));
  }
};

$("prev").onclick = () => submit({ kind: "select", index: game.selected - 1 });
$("next").onclick = () => submit({ kind: "select", index: game.selected + 1 });
$("roll").onclick = () => submit({ kind: "reroll" });
$("rephrase").onclick = () => submit({ kind: "rephrase" });
// Switching existing versions must never generate or bill another answer.
function browseVersion(direction) {
  if ($("versions").hidden || game.count < 2 || window.getSelection()?.toString()) return;
  $(direction < 0 ? "prev" : "next").click();
}
let swipe;
$("latest").onpointerdown = e => {
  if (e.pointerType === "touch" && e.isPrimary && !e.target.closest("button")) {
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
};
$("latest").onpointercancel = () => {
  swipe = null;
};
$("latest").onpointerup = e => {
  if (!swipe || swipe.id !== e.pointerId) return;
  const dx = swipe.x - e.clientX;
  const dy = swipe.y - e.clientY;
  swipe = null;
  if (Math.abs(dx) > Math.max(56, Math.abs(dy) * 1.6)) browseVersion(dx);
};
story.onkeydown = e => {
  if (!e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    browseVersion(e.key === "ArrowLeft" ? -1 : 1);
  }
};
function beginEdit(reply = null) {
  if (!game.turn || game.active || editing) return;
  const action = game.turn.action;
  draft = { text: input.value, target, whisper: privacy.checked };
  editing = true;
  editingReply = reply;
  interpret = bindInput(game.turn.vocabulary);
  $("editLabel").textContent = reply
    ? "改写" + (reply.entry.by === "天意" ? "环境" : reply.entry.by) + " · 这句原有的行动和记录会撤回，之后重新演绎"
    : "改写上一轮 · 原版保留";
  input.value = reply ? reply.entry.text : action.raw || describeAction(action);
  target = reply ? game.focus : action.kind === "look" ? "四周" : action.kind === "talk" ? action.to : game.turn.focus;
  privacy.checked = !reply && !!(action.whisper || action.close) && !action.gift;
  targets();
  controls();
  fitDraft();
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}
$("edit").onclick = () => beginEdit();
$("discard").onclick = () => {
  editing = false;
  editingReply = null;
  interpret = bindInput(game.vocabulary);
  input.value = draft.text;
  target = draft.target;
  privacy.checked = draft.whisper;
  targets();
  controls();
  fitDraft();
  input.focus();
};
async function stop(keep) {
  if (!game.active || busy) return;
  try {
    const { cancelled } = await api("cancel", { id: game.active.id, keep });
    if (!cancelled) issue("这次回应已经结束，请查看最新进度。");
  } catch (error) {
    issue(error.message);
  }
  await refresh();
  if (!input.disabled) input.focus();
}
$("cancel").onclick = () => stop(false);
$("cut").onclick = () => stop(true);
$("resume").onclick = () => submit({ kind: "continue" });
$("end").onclick = () => submit({ kind: "stop" });
privacy.onchange = () => {
  // Keep the recipient shown before the click, even when it was inferred from the sentence.
  if (privacy.checked && input.value.trim()) {
    const current = interpret(input.value, {
      to: target,
      place: (editing ? game.turn : game).place,
      whisper: false,
      nearby: nearby(),
      director: game.director,
      rp: game.rp,
    });
    if (current.kind === "talk") target = current.to;
    if (current.kind === "look") target = "四周";
  }
  controls();
};
input.oninput = () => {
  controls();
  fitDraft();
};
input.onkeydown = event => {
  if (event.key === "Escape" && editing && !busy) $("discard").click();
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing && !matchMedia("(pointer: coarse)").matches) {
    event.preventDefault();
    if (!$("send").disabled) $("compose").requestSubmit();
  }
};
$("compose").onsubmit = e => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || game.active || $("send").disabled) return;
  if (editingReply) submit({ kind: "editReply", index: editingReply.index, text }, true);
  else submit({ kind: editing ? "rewrite" : "play", text, to: target, whisper: privacy.checked }, true);
};
for (const id of ["send", "wait", "saves", "review", "journal", "line", "help"]) $(id).disabled = true;
refresh();
