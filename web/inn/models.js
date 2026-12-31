// Each dialog gets a fresh, redacted view. Never put credentials in the
// gameplay form, page storage, query string or saved browser preferences.
export function modelSettings({ el, button, api, show, panel, sheet, refresh }) {
  return async function open() {
    show("模型设置");
    const loading = el("p", "正在读取本机配置…");
    panel.append(loading);
    let data;
    try {
      data = await api("models");
    } catch (err) {
      loading.textContent = err.message;
      return;
    }
    if (!sheet.open || !panel.contains(loading)) return;
    const box = el("form", undefined, "authorForm modelForm");
    box.autocomplete = "off";
    panel.replaceChildren(box);
    const choices = el("select");
    const active = el("p");
    const note = el("div", undefined, "modelResult");
    note.setAttribute("role", "status");
    const controls = el("div", undefined, "row");
    const label = (parent, title, field) => {
      const wrap = el("label", title);
      wrap.append(field);
      parent.append(wrap);
      return field;
    };
    const field = (parent, title, type = "text") => {
      const input = el("input");
      input.type = type;
      input.spellcheck = false;
      input.autocomplete = "off";
      return label(parent, title, input);
    };
    box.append(active);
    label(box, "模型方案", choices);
    const name = field(box, "方案名称");
    name.placeholder = "可留空，默认使用模型 ID";
    name.maxLength = 80;
    const url = field(box, "服务地址 · OpenAI 兼容", "url");
    url.required = true;
    url.placeholder = "https://api.example.com/v1";
    const key = field(box, "API Key", "password");
    key.autocomplete = "new-password";
    const local = el("input");
    local.type = "checkbox";
    const localLabel = el("label", "本机服务无需密钥", "localModel");
    localLabel.prepend(local);
    box.append(localLabel);
    const ids = el("datalist");
    ids.id = "providerModels";
    const row = el("div", undefined, "idRow");
    box.append(row, ids);
    const main = field(row, "人物模型 ID");
    main.placeholder = "手动输入或从列表选择";
    main.required = true;
    const list = button("读取列表", () => send("list"), "outlined");
    row.append(list);
    const advanced = el("details");
    advanced.append(el("summary", "分角色与生成参数"));
    const inner = el("div", undefined, "modelExtra");
    advanced.append(inner);
    box.append(advanced);
    const director = field(inner, "天意模型 ID");
    director.placeholder = "留空跟随人物模型";
    const author = field(inner, "角色创建模型 ID");
    author.placeholder = "留空跟随天意模型";
    for (const f of [main, director, author]) {
      f.setAttribute("list", ids.id);
      f.maxLength = 200;
    }
    const pair = el("div", undefined, "fieldPair");
    inner.append(pair);
    const temp = field(pair, "温度 · 0 到 2", "number");
    temp.min = 0;
    temp.max = 2;
    temp.step = "any";
    temp.placeholder = "服务默认";
    const limit = field(pair, "单次输出上限 · tokens", "number");
    limit.min = 128;
    limit.max = 4096;
    limit.step = 1;
    limit.placeholder = "1024";
    const route = el("select");
    route.setAttribute("aria-label", "测试用途");
    for (const [id, title] of [
      ["modelId", "人物"],
      ["directorModel", "天意"],
      ["authorModel", "角色创建"],
    ])
      route.add(new Option(title, id));
    const check = button("测试连接", () => send("test"), "outlined");
    const save = el("button", "保存并启用", "primary");
    const reset = button("恢复启动配置", () => send("reset"), "outlined");
    const remove = button(
      "删除方案",
      () => {
        if (confirm("删除此方案及其本机密钥？如果正在使用，会恢复启动配置。")) send("delete");
      },
      "ownerLink",
    );
    const actions = el("div", undefined, "modelActions");
    controls.append(route, check);
    const foot = el(
      "p",
      "方案内共用地址和密钥。测试会发 1 次简短请求检查流式回复和工具调用，不带剧情。保存后所有旅程从下一次请求开始使用。",
    );
    actions.append(reset, remove, save);
    box.append(controls, foot, note, actions);
    const profiles = () => [data.defaults, ...data.profiles];
    function populate() {
      choices.replaceChildren();
      for (const p of profiles()) {
        const title = p.id === "default" ? "启动配置（修改后另存）" : p.name;
        choices.add(new Option((p.id === data.active ? "使用中 · " : "") + title, p.id));
      }
      choices.add(new Option("＋ 新建方案", ""));
      choices.value = data.active;
      const p = profiles().find(v => v.id === data.active);
      active.textContent = data.configured
        ? "当前使用 " + p.name + " · " + p.modelId
        : "当前没有可用密钥，请填写下方连接信息。";
      reset.hidden = data.active === "default";
      load();
    }
    const selected = () => profiles().find(p => p.id === choices.value) ?? data.defaults;
    function serviceChanged() {
      const original = selected();
      let normalized = "";
      let isLocal = false;
      try {
        const address = new URL(url.value.trim());
        normalized = address.href.replace(/\/+$/, "").replace(/\/chat\/completions$/i, "");
        isLocal = ["localhost", "[::1]"].includes(address.hostname) || /^127\.\d+\.\d+\.\d+$/.test(address.hostname);
      } catch {}
      localLabel.hidden = !isLocal;
      if (!isLocal) local.checked = false;
      key.disabled = local.checked;
      key.required = !local.checked && !(original.hasKey && normalized === original.baseUrl);
      key.placeholder = local.checked ? "不发送密钥" : key.required ? "输入此服务的 API Key" : "已有密钥，留空沿用";
      ids.replaceChildren();
    }
    function load() {
      const p = selected();
      const fresh = !choices.value || (p.id === "default" && !p.hasKey);
      save.textContent = choices.value === "default" && !fresh ? "另存并启用" : "保存并启用";
      name.value = fresh || p.id === "default" ? "" : p.name;
      url.value = p.baseUrl;
      key.value = "";
      local.checked = p.noKey;
      main.value = fresh ? "" : p.modelId;
      director.value = fresh ? "" : p.directorModel;
      author.value = fresh ? "" : p.authorModel;
      temp.value = p.temperature ?? "";
      limit.value = p.maxTokens;
      advanced.open = !!(director.value || author.value || temp.value || limit.value !== "1024");
      remove.hidden = fresh || p.id === "default";
      route.value = "modelId";
      message("");
      serviceChanged();
    }
    function message(text, failed = false) {
      note.textContent = text;
      note.classList.toggle("authorError", failed);
    }
    box.oninput = () => message("");
    choices.onchange = load;
    key.oninput = () => ids.replaceChildren();
    url.oninput = () => {
      key.value = "";
      local.checked = false;
      serviceChanged();
    };
    local.onchange = () => {
      key.value = "";
      serviceChanged();
    };
    box.onsubmit = e => {
      e.preventDefault();
      send("save");
    };
    box.addEventListener(
      "invalid",
      e => {
        if (advanced.contains(e.target)) advanced.open = true;
      },
      true,
    );
    sheet.addEventListener(
      "close",
      () => {
        key.value = "";
      },
      { once: true },
    );
    let running = false;
    async function send(action) {
      if (running) return;
      if (action === "test" && !box.reportValidity()) return;
      if (action === "list" && (!url.reportValidity() || !key.reportValidity())) return;
      const args = { action, id: choices.value, revision: data.revision };
      if (action !== "delete" && action !== "reset")
        Object.assign(args, {
          name: name.value.trim(),
          baseUrl: url.value.trim(),
          apiKey: local.checked ? "" : key.value.trim(),
          noKey: local.checked,
          modelId: main.value.trim(),
          directorModel: director.value.trim(),
          authorModel: author.value.trim(),
          temperature: temp.value === "" ? null : temp.valueAsNumber,
          maxTokens: limit.value === "" ? 1024 : limit.valueAsNumber,
          route: route.value,
        });
      running = true;
      const fields = box.querySelectorAll("button,input,select");
      for (const f of fields) f.disabled = true;
      message(action === "list" ? "正在读取模型列表…" : action === "test" ? "正在测试连接和工具调用…" : "正在保存…");
      try {
        const result = await api("models", args);
        if (action === "list") {
          ids.replaceChildren(...result.models.map(id => new Option(id, id)));
          message(
            result.models.length
              ? "已读取 " + result.models.length + " 个模型，在模型 ID 栏选择或输入。"
              : "列表为空，可以手动填写模型 ID。",
          );
        } else if (action === "test") {
          message(
            result.model +
              " · " +
              (result.durationMs / 1000).toFixed(2) +
              " 秒 · " +
              (result.tool ? "连接正常，工具调用成功。" : "已收到文本，但未调用工具。天意和人物创建可能无法正常工作。"),
            !result.tool,
          );
        } else {
          data = result;
          populate();
          message(
            action === "save" ? "已启用，下一次请求生效。" : action === "delete" ? "方案已删除。" : "已恢复启动配置。",
          );
          await refresh();
        }
      } catch (err) {
        message(err.message, true);
      } finally {
        running = false;
        for (const f of fields) f.disabled = false;
        key.disabled = local.checked;
        if (sheet.open && panel.contains(note)) note.scrollIntoView({ block: "nearest" });
      }
    }
    populate();
  };
}
