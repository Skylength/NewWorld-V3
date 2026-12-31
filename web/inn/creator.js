// Creator input never goes through the RP composer. Only the explicit owner
// view requests unpublished material. All pasted text is rendered as text.
export function creatorTools({ el, button, api, show, panel, submit, current }) {
  const tags = { cultivation: "修仙穿越", dynasty: "架空古代", custom: "自由创作", inn: "开发剧本" };
  const color = { cultivation: "雪", dynasty: "驿", inn: "栈" };
  const warn = "保存会确认当前选中的剧情版本，从这里继续。";
  let draft = null;
  const form = () => {
    const box = el("form", undefined, "authorForm");
    panel.append(box);
    return box;
  };
  function input(box, label, value, limit, rows = 0, hint = "") {
    const wrap = el("label", label);
    const field = el(rows ? "textarea" : "input");
    if (rows) field.rows = rows;
    field.placeholder = hint;
    field.value = value ?? "";
    if (rows) {
      field.addEventListener("input", () =>
        field.setCustomValidity(
          field.value.length > limit
            ? "最多 " + limit + " 个字符，当前 " + field.value.length + " 个。请缩短后保存。"
            : "",
        ),
      );
    } else field.maxLength = limit;
    wrap.append(field);
    box.append(wrap);
    return field;
  }
  function next(box, title, onSend) {
    const { id, revision } = current();
    const commit = el("button", title, "primary");
    const error = el("div", undefined, "authorError");
    error.setAttribute("role", "alert");
    box.append(error, commit);
    box.onsubmit = async event => {
      event.preventDefault();
      if (commit.disabled) return;
      commit.disabled = true;
      error.textContent = "";
      try {
        if (id !== current().id || revision !== current().revision)
          throw Error("旅程已切换或进度有变。请先保留草稿，再打开创作窗口。");
        const action = onSend();
        await submit(action, false, true);
      } catch (e) {
        error.textContent = e.message;
        error.scrollIntoView({ block: "nearest" });
      } finally {
        commit.disabled = false;
      }
    };
    return commit;
  }
  function fields(box, book, section) {
    const fields = {};
    if (section !== "me") {
      fields.lore = input(
        box,
        "世界观 · 所有人都能了解的背景",
        book.lore,
        12000,
        5,
        "直接粘贴时代、势力、世界规则和当下局势…",
      );
      fields.lore.required = true;
      const hidden = el("details");
      hidden.append(el("summary", book.hidden ? "世界暗线 · 展开会剧透" : "添加世界暗线（可选）"));
      fields.hidden = input(hidden, "暗线 · 只交给天意", book.hidden, 4000, 3, "未揭晓的旧案、势力的隐秘计划…");
      box.append(hidden);
    }
    if (section !== "world") {
      fields.identity = input(box, "公开身份 · 在场者能看见", book.identity, 1000, 2, "衣着、外貌、别人能看出的身份…");
      fields.privateBio = input(
        box,
        "私人来历 · 只留给你",
        book.privateBio,
        8000,
        3,
        "穿越前的经历、秘密和想法，不会发给人物或天意。",
      );
    }
    return fields;
  }
  const read = fields => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.value]));
  function start(book) {
    const custom = book.script === "custom";
    show(custom ? "写自己的世界" : "启程 · " + book.title, true);
    const box = form();
    const fixed = {};
    if (custom) {
      const pair = el("div", undefined, "fieldPair");
      box.append(pair);
      fixed.title = input(pair, "剧本名", book.title, 32);
      fixed.hero = input(pair, "你的公开称谓", book.hero, 24);
      fixed.home = input(pair, "出发地", book.sites[0].name, 24);
      fixed.other = input(pair, "第二处地点", book.sites[1].name, 24);
      fixed.opening = input(box, "开场 · 当时在场者可见", "", 2000, 3, "眼前发生了什么？也可以留空。");
      box.append(el("p", "自创世界从独处开始。进入后可在「创作」里粘贴人物卡，或直接向四周探索。"));
    } else {
      const excerpt = el("p", book.opening, "excerpt");
      box.append(excerpt);
      fixed.hero = input(box, "你的公开称谓", book.hero, 24);
      fixed.hero.oninput = () => {
        excerpt.textContent = book.opening.replaceAll(book.hero, () => fixed.hero.value.trim() || book.hero);
      };
    }
    const info = fields(box, book);
    box.append(
      el("p", "人物、天意与创作任务会使用本机配置的模型。私人来历仅保存在本机。开局不请求模型，新存档会单独保留。"),
    );
    next(box, "进入世界", () => ({ kind: "story", script: book.script, ...read(fixed), ...read(info) }));
  }
  async function choose(root) {
    root.replaceChildren(el("p", "正在读取剧本…"));
    try {
      const books = await api("stories");
      root.replaceChildren();
      for (const book of books) {
        if (book.script === "custom") {
          root.append(button("＋  粘贴自己的世界观，另起一局", () => start(book), "customStart"));
          continue;
        }
        const card = button("", () => start(book), "storyPick " + book.script);
        const top = el("span", tags[book.script], "settingTag");
        top.append(el("b", color[book.script]));
        card.append(
          top,
          el("strong", book.title),
          el("span", book.opening, "teaser"),
          el("span", book.hero + "　·　" + book.sites[0].name + "　↗", "depart"),
        );
        root.append(card);
      }
    } catch (err) {
      root.replaceChildren(
        el("p", err.message),
        button("重新读取", () => choose(root), "outlined"),
      );
    }
  }
  function openings() {
    show("选择新旅程", true);
    const root = el("div", undefined, "journeyList");
    panel.append(root);
    choose(root);
  }

  function cast(data) {
    const g = current();
    show("创作人物", true);
    const box = form();
    const prior = draft?.id === g.id ? draft : null;
    const source = input(
      box,
      "人物设定 · 可直接粘贴整张角色卡",
      prior?.source,
      12000,
      7,
      "只写一句也可以，例如「一个喜欢装糊涂的师姐，正四处寻找失散的弟弟」。请注明哪些秘密连本人也不知道。",
    );
    source.required = true;
    const mode = el("select");
    const label = el("label", "人物何时存在");
    const other = g.sites.find(p => p !== g.place);
    label.append(mode);
    for (const [key, title] of [
      ["now", "立即登场 · " + g.place],
      ["elsewhere", "已存在，尚未相遇 · " + other],
      ["later", "等待合适时机创建"],
    ])
      mode.add(new Option(title, key));
    mode.value = prior?.mode ?? "now";
    const options = el("div", undefined, "deferred");
    const place = el("select"),
      siteLabel = el("label", "登场地点");
    siteLabel.append(place);
    place.add(new Option("由天意选择", ""));
    for (const name of g.sites) place.add(new Option(name, name));
    place.value = prior?.place ?? "";
    options.append(siteLabel);
    const when = input(
      options,
      "登场契机 · 提供给天意",
      prior?.when,
      240,
      2,
      "例如：有人当众说出“山河为证”，请一位见证人来。只选地点则在下次抵达时直接创建。",
    );
    options.append(
      el(
        "p",
        "契机里加引号的词（2 至 40 字）在公开交谈中出现，或点名的实物有了交接、拾取、放下记录，会提醒天意判断。私语、心声不触发。",
      ),
    );
    const note = el("p");
    function update() {
      options.hidden = mode.value !== "later";
      note.textContent =
        {
          now: "现在生成，落在你所在的地点。新人物不会知道此前的谈话。",
          elsewhere: "现在生成，先在另一处独立生活。初次相遇前不会出现在你的交谈名单里。",
          later:
            "预留 1 个名额，暂不调用模型。只选地点会在你下次抵达时创建。写了契机则由天意在观察、抵达或阶段回顾时判断。可以提前让其登场或取消预留。",
        }[mode.value] +
        " " +
        warn;
      commit.textContent = options.hidden ? "生成人物" : "预留人物";
    }
    box.append(
      label,
      options,
      note,
      el("p", "所有创作人物都是 ANPC。原文保存在本局，生成时会发送给配置的模型。当前剩余 " + data.free + " 个名额。"),
    );
    const commit = next(box, "生成人物", () => {
      if (mode.value === "later" && !place.value && !when.value.trim())
        throw Error("请选择地点，或写下需要天意判断的契机。");
      draft = { id: g.id, source: source.value, mode: mode.value, when: when.value, place: place.value };
      return mode.value === "later"
        ? { kind: "reserve", source: source.value, place: place.value, when: when.value }
        : { kind: "cast", mode: mode.value, source: source.value };
    });
    mode.onchange = update;
    update();
    source.focus();
  }
  function archive(title, material) {
    const d = el("details");
    d.append(el("summary", title));
    for (const [key, value] of material) if (value) d.append(el("h3", key), el("p", value));
    panel.append(d);
    return d;
  }
  function edit(book, section) {
    show(section === "me" ? "我的角色 · " + book.hero : "世界观 · " + book.title, true);
    const box = form(),
      info = fields(box, book, section);
    box.append(el("p", warn + " 已有经历会保留。"));
    next(box, "保存设定", () => ({ kind: "settings", ...read(info) }));
  }
  async function manage() {
    show("世界创作", true);
    const tip = el("p", "这里是创作者视角。资料不作为台词发送，展开档案可能提前知道秘密。");
    panel.append(tip);
    try {
      const data = await api("creator"),
        g = current();
      if (!panel.contains(tip)) return;
      if (data.id !== g.id || data.revision !== g.revision) throw Error("当前旅程已变化，请重新打开。");
      const book = data.book;
      const row = el("div", undefined, "row");
      row.append(
        button("世界观", () => edit(book, "world"), "outlined"),
        button("我的角色 · " + book.hero, () => edit(book, "me"), "outlined"),
      );
      const add = button("＋ 创作人物", () => cast(data), "primary");
      add.disabled = !data.free;
      row.append(add);
      panel.append(
        row,
        el("h3", "重要人物　" + (data.maxCast - data.free) + " / " + data.maxCast),
        el(
          "p",
          data.people.length + " 人已存在　·　" + data.reserved.length + " 人待创建　·　" + data.free + " 个空位",
        ),
      );
      for (const c of data.reserved) {
        const det = archive("预留 · " + (c.place || "天意安排") + " · " + (c.when || "下次抵达"), [
          ["创作原文", c.source],
        ]);
        const buttons = el("div", undefined, "row");
        buttons.append(
          button("现在让此人登场", () => submit({ kind: "cast", reserveId: c.id }), "primary"),
          button(
            "取消预留",
            () => {
              if (confirm("取消后会释放此人的预留名额。" + warn)) submit({ kind: "release", reserveId: c.id });
            },
            "outlined",
          ),
        );
        det.append(buttons);
      }
      for (const p of data.people) {
        const met = p.contacts.includes(g.player);
        archive([p.name, p.role, met ? "已相遇" : "尚未相遇"].join(" · "), [
          ["创建与位置", p.origin + " · " + (p.walk ? "正前往" + p.walk.to : p.place)],
          ["初见", p.description],
          ["创作原文", p.source],
          ["本人所知", p.self],
          ["本人可回忆的原文", p.references?.map(([a, b]) => p.source.slice(a, b)).join("\n")],
          ["本人未知的真相", p.secret],
          ["私人便笺", p.journal],
        ]);
      }
      panel.append(el("p", "背景路人不占名额。天意也可以在故事需要时创建重要人物，不会动用你已经预留的名额。"));
    } catch (err) {
      if (panel.contains(tip)) panel.append(el("p", err.message));
    }
  }
  return {
    choose,
    openings,
    manage,
    clearDraft: () => {
      draft = null;
    },
  };
}
