// The composer and server share the same short list of explicit, mechanical actions.
// Questions, dialogue, conditional statements and plans always remain roleplay.
const numbers = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function minutes(span) {
  if (span === "一刻钟") return 15;
  if (span === "半小时" || span === "半个小时") return 30;
  if (span === "半天") return 720;
  const amount = span.replace(/个?小时|分钟|天|日|时辰/g, "");
  const [left, right] = amount.split("十");
  const n = right !== undefined ? (numbers[left] || 1) * 10 + (numbers[right] || 0) : numbers[amount] || Number(amount);
  return n * (/天|日/.test(span) ? 1440 : /时辰/.test(span) ? 120 : /小时/.test(span) ? 60 : 1);
}

function labels(groups) {
  const names = new Map();
  for (const [name, aliases] of Object.entries(groups)) for (const label of [name, ...aliases]) names.set(label, name);
  const pattern = [...names.keys()]
    .sort((a, b) => b.length - a.length)
    .map(t => t.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&"))
    .join("|");
  return { pattern: pattern || "(?!)", get: label => names.get(label) };
}

// Bind once for this story. Only explicit addresses and physical commands
// use these words. Ordinary conversation is left intact for the active agent.
export function bindInput(vocabulary) {
  const p = labels(vocabulary.people),
    items = labels(vocabulary.objects),
    places = labels(vocabulary.places);
  const who = "(" + p.pattern + ")",
    what = "(" + items.pattern + ")",
    where = "(" + places.pattern + ")";
  const indirect = "(" + p.pattern + "|他|她|你|对方)";
  const grammar = {
    named: label => p.get(label) || "众人",
    itemName: items.get,
    letter: new RegExp("^我?给" + who + "留(?:下|了)?(?:一?[封张])?(?:信|字条|纸条)[：:]\\s*(.+)$", "s"),
    whisper: new RegExp("^我?(?:私下|悄悄|低声|小声|轻声|凑近|耳语)(?:对|问|告诉|跟|向)?" + indirect),
    aside: new RegExp("^我?(?:向|对|跟|看向|走近|望向)" + indirect + "[，, ]*(?:低声|小声|轻声|耳语|悄声|悄悄)"),
    give: new RegExp(
      "^我?(?:将|把)?(?:手中的|手里的|那把|那只|这把|这只)?" + what + "(?:交给|递给|送给|还给|给)" + indirect + "(.*)$",
      "s",
    ),
    item: new RegExp(
      "^我?(?:弯腰|伸手|俯身)?(拿起|捡起|拾起|拿上|带上|抱起|取走|拿走|放下|搁下|留下)(?:了)?(?:那把|那只|这把|这只|地上的|石阶上的)?" +
        what +
        "(?:[，,。 ]+(.*))?$",
    ),
    group: new RegExp("^我?(?:对|问|告诉|看向)?" + who + "[、和与]" + who + "(?=说|问|道|[，,：:！! 。“])"),
    address: new RegExp(
      "^(?:我?(?:转身|转头)?(?:对|向|问|跟|看向|望向|看着|走向|叫住|告诉))?(" +
        p.pattern +
        "|大家|众人|各位)(?=说|问|道|[，,：:！! 。“「、])",
    ),
    mentions: new RegExp("说[道：:]|问[道：:]|" + p.pattern),
    move: new RegExp(
      "^我?(?:也|这就|现在就|跟着|跟上)?(?:起身|出门|转身|径直|独自)?(?:离开(?:" +
        places.pattern +
        ")[，, ]*)?(?:回到?|走回|去|前往|走到|走向|走去|来到|赶往|动身去|动身前往)" +
        where +
        "(?:去|看看|看一看|瞧瞧)?$",
    ),
    waitAt: new RegExp("^我?在" + where + "(?=等|静候|旁听)"),
    look: new RegExp(
      "^我?(?:仔细|悄悄|凑近|俯身|低头|抬头|探头|走到窗前[，,]?)?(?:观察|环顾|察看|查看|检查|端详|看看|打量|打开|推开|翻看|辨认|读一读|读读|四下望|朝窗外|寻找|去找|打听有没有|拜访|求见|(?:望向|看向)" +
        where +
        ")",
    ),
    site: places.get,
  };
  return (raw, context) => interpret(raw, context, grammar);
}

/**
 * @param {string} raw
 * @param {{ to:string, place:string, whisper:boolean, nearby:string[], director:boolean, rp:boolean }} context
 * @returns {Record<string, any>}
 */
function interpret(raw, context, grammar) {
  const thoughts = [];
  let text = raw
    .trim()
    .replace(/【([^【】]*)】|（(?:我)?(?:心想|心声|心里想)[：:，, ]*([^（）]*)）/g, (_, a, b) => {
      if ((a ?? b).trim()) thoughts.push((a ?? b).trim());
      return "";
    })
    .trim();
  if (/[【】]|（(?:我)?(?:心想|心声|心里想)/.test(text)) return { error: "请补全心声括号再发送" };
  const cues = [];
  text = text
    .replace(/[（(](?:演绎|场外|OOC)\s*[:：]([^()（）\n]*)[）)]/gi, (_, cue) => {
      if (cue.trim()) cues.push(cue.trim());
      return "";
    })
    .trim();
  const cue = cues.join("\n");
  if (/[（(](?:演绎|场外|OOC)\s*[:：]/i.test(text) || cue.length > 180) {
    return { error: "场外提示限 180 字，请检查括号" };
  }
  if (/^(?:我)?(?:心想|心声|心里想)[：:，,]/.test(text)) {
    thoughts.push(text.slice(text.search(/[：:，,]/) + 1).trim());
    text = "";
  }
  const aside = thoughts.join("\n");
  if (!text && cue) return { error: "请在场外提示之外写下要演绎的内容" };
  if (!text) return aside ? { kind: "think", aside } : { error: "写下想说的话或行动" };
  const result = classify(text, context, grammar);
  if (cue && !result.error && !["talk", "look", "listen"].includes(result.kind)) {
    return { error: "场外提示可用于交谈、观察或无时长旁听" };
  }
  return { ...result, ...(aside ? { aside } : {}), ...(cue ? { cue } : {}) };
}

function classify(text, context, grammar) {
  const { named, itemName } = grammar;
  const destination = line => grammar.site(line.match(grammar.move)?.[1]);
  const { nearby, director, rp } = context;
  let { to, whisper } = context;
  const action = text
    .replace(/[*＊]/g, "")
    .replace(/[。.]$/, "")
    .trim();
  const letter = rp && text.match(grammar.letter);
  if (letter) {
    const to = named(letter[1]);
    if (nearby.includes(to)) return { error: to + "就在这里，可以直接私语" };
    const body = letter[2].trim();
    if (!body || body.length > 600) return { error: "字条请写 1 至 600 字" };
    return { kind: "letter", to, text: body };
  }
  const resolve = label => (/^(你|他|她|对方)$/.test(label) ? (nearby.includes(to) ? to : null) : named(label));
  const low = action.match(grammar.whisper) || action.match(grammar.aside);
  if (low) {
    to = resolve(low[1]);
    if (!to) return { error: "请先点选要私下交谈的人" };
    whisper = true;
  }
  if (
    director &&
    ((to === "四周" && whisper) || /^我?(?:暗自|独自|悄悄|偷偷)(?:观察|端详|查看|辨认|检查|看)/.test(action))
  ) {
    return { kind: "look", text, close: true };
  }
  if (!whisper) {
    // Speaking to an open crowd is public. A private look at the same crowd
    // must not announce the player's intention.
    if (
      director &&
      (/^我?(?:(?:对|向|朝)(?:着)?(?:四周|众人|周围|人群))?(?:大声|高声|扬声|当众|公开)(?:说|喊|问|宣|招|征|求|找|寻|叫|邀)/.test(
        action,
      ) ||
        (to === "四周" &&
          /(?:^|[，。！；\n])我?(?:公开|当众|高声|大声|扬声)(?:说|喊|问|宣|招|征|求|找|寻|叫|邀)/.test(action)))
    ) {
      return { kind: "look", text, aloud: true };
    }
    const at = action.match(grammar.waitAt);
    const wait = (at ? action.slice(at[0].length) : action).match(
      /^我?(独处|回房|回到?客房|上楼|旁听|等|等待|静候|坐下旁听)(?:休息|歇息|等|上|了)?\s*(一刻钟|半个?小时|半天|(?:[一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九]|[1-9]\d{0,3})(?:分钟|个?小时|天|日|时辰))$/,
    );
    if (wait && at && grammar.site(at[1]) !== context.place)
      return { error: "你还在" + context.place + "，请先去" + grammar.site(at[1]) };
    if (wait) return { kind: "wait", minutes: minutes(wait[2]), away: /^回|上楼|独处/.test(wait[1]) };
    if (
      /^我?(?:坐在角落里?|在窗边坐下|坐下|不说话|不作声|不插话)?[，, ]*(?:静静地?|继续|默默地?|安静地?)?(?:旁听|听他们(?:说话|交谈|聊(?:天|下去)?)|听听他们怎么说|等他们开口)$/.test(
        action,
      )
    ) {
      return nearby.length ? { kind: "listen" } : { error: "四下无人，先等候片刻或去别处看看。" };
    }
    if (rp) {
      const move = destination(action);
      if (move) return { kind: "move", to: move };
      const give = action.match(grammar.give);
      if (give) {
        const item = itemName(give[1]),
          person = resolve(give[2]);
        if (!person) return { error: "请先点选收下物品的人" };
        if (!give[3]) return { kind: "give", item, to: person };
        const words = give[3].match(
          /^[，,。 ]*(低声|悄声|轻声|小声)?(?:说|道|叮嘱|说道|问道|问)?[：:，, ]*([“「‘"][\s\S]+[”」’"])$/,
        );
        if (words) return { kind: "talk", text: words[2], to: person, whisper: !!words[1], gift: item };
      }
      const item = action.match(grammar.item);
      if (item) {
        const take = !/放下|搁下|留下/.test(item[1]);
        if (!item[3]) return { kind: take ? "take" : "drop", item: itemName(item[2]) };
        const place = destination(item[3]);
        if (take && place) return { kind: "move", to: place, pickup: itemName(item[2]) };
      }
    }
    const group = action.match(grammar.group);
    const address = action.match(grammar.address);
    if (group && to !== "四周") to = [...new Set(group.slice(1).map(named))].join("、");
    else if (address && to !== "四周") to = named(address[1]);
    else if (director && grammar.look.test(action) && !grammar.mentions.test(action)) to = "四周";
    if (to === "四周") return director ? { kind: "look", text } : { error: "本局未启用天意" };
  }
  if (!nearby.length) return { error: "这里只有你。可以等一等，或前往另一处。" };
  if (whisper && (to === "众人" || to.includes("、"))) return { error: "私语需要指定一人" };
  if (to !== "众人") {
    const absent = to.split("、").find(name => !nearby.includes(name));
    if (absent !== undefined) return { error: absent ? absent + "不在这里" : "请选择一个在场的人" };
  }
  return { kind: "talk", text, to, whisper };
}
