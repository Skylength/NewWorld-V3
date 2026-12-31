import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { openKey, sealKey } from "../local/credentials.js";
import { LocalError } from "../local/http.js";
import { atomicWrite } from "../local/snapshot.js";
import {
  checkConnection,
  connect,
  listModels,
  localEndpoint,
  normalizeEndpoint,
  type Endpoint,
  type Generation,
} from "./connection.js";
import { readModelSettings } from "./routing.js";
import type { PiModelRuntime } from "./runtime.js";

type Route = "modelId" | "directorModel" | "authorModel";
type Profile = Generation &
  Record<Route, string> & {
    id: string;
    name: string;
    baseUrl: string;
    noKey: boolean;
    secret?: string;
  };
type Registry = { active: string; profiles: Profile[] };
type Data = Record<string, unknown>;
const systemId = "default";

function label(value: unknown, max = 200): string {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.length > max || /[\x00-\x1F\x7F]/.test(value))
    throw new LocalError("名称或模型 ID 无效");
  return value.trim();
}

function form(data: Data) {
  const modelId = label(data.modelId);
  if (!modelId) throw new LocalError("请填写人物模型 ID");
  const temperature = data.temperature ?? null;
  const maxTokens = data.maxTokens ?? 1024;
  if (
    temperature !== null &&
    (typeof temperature !== "number" || !Number.isFinite(temperature) || temperature < 0 || temperature > 2)
  ) {
    throw new LocalError("温度请留空或填入 0 至 2 的数值");
  }
  if (typeof maxTokens !== "number" || !Number.isInteger(maxTokens) || maxTokens < 128 || maxTokens > 4096) {
    throw new LocalError("单次输出上限应为 128 至 4096 的整数");
  }
  return {
    name: label(data.name, 80) || modelId.slice(0, 80),
    modelId,
    directorModel: label(data.directorModel),
    authorModel: label(data.authorModel),
    temperature,
    maxTokens,
  };
}

function routeId(p: Profile, role: Route) {
  return p[role] || p.directorModel || p.modelId;
}

// This registry belongs to one local service. Neither the registry nor API
// credentials pass through the game command log or the in-world snapshot.
export class ModelProfiles {
  private readonly file: string;
  private readonly defaults: Profile;
  private readonly envKey: string;
  private registry: Registry;
  private revision: string = randomUUID();
  private endpoint: Endpoint | undefined;
  private readonly runtimes = new Map<string, PiModelRuntime>();

  constructor(directory: string, product: boolean) {
    const { apiKey, baseUrl, textId: modelId, structureId: directorModel } = readModelSettings();
    this.envKey = apiKey;
    this.defaults = {
      id: systemId,
      name: "启动配置",
      modelId,
      directorModel: directorModel === modelId ? "" : directorModel,
      authorModel: "",
      baseUrl: normalizeEndpoint(baseUrl),
      temperature: null,
      maxTokens: 1024,
      noKey: false,
    };
    this.file = join(directory, product ? "world-models.json" : "inn-models.json");
    this.registry = existsSync(this.file)
      ? JSON.parse(readFileSync(this.file, "utf8"))
      : { active: systemId, profiles: [] };
    try {
      this.endpoint = this.resolve(this.current);
    } catch {
      this.endpoint = undefined;
    }
  }

  private get current() {
    return this.registry.active === systemId ? this.defaults : this.find(this.registry.active);
  }

  private find(id: unknown) {
    const p = this.registry.profiles.find(p => p.id === id);
    if (!p) throw new LocalError("找不到该模型方案，请重新打开设置", 409);
    return p;
  }

  get ready() {
    return !!this.endpoint;
  }
  get modelId() {
    return this.endpoint ? this.current.modelId : null;
  }
  get version() {
    return this.revision;
  }

  runtime(role: Route) {
    if (!this.endpoint) throw new LocalError("请先在「模型」里设置可用的服务和凭据", 503);
    const id = routeId(this.current, role);
    let rt = this.runtimes.get(id);
    if (!rt) {
      rt = connect(this.endpoint, id, this.current);
      this.runtimes.set(id, rt);
    }
    return rt;
  }

  redact(message: string) {
    return this.endpoint?.apiKey ? message.replaceAll(this.endpoint.apiKey, "[已隐藏]") : message;
  }

  view() {
    const show = ({ secret, ...p }: Profile) => ({ ...p, hasKey: !!secret || (!p.noKey && this.canUseEnv(p.baseUrl)) });
    return {
      active: this.registry.active,
      revision: this.revision,
      configured: this.ready,
      defaults: show(this.defaults),
      profiles: this.registry.profiles.map(show),
    };
  }

  private canUseEnv(url: string) {
    return !!this.envKey && url === this.defaults.baseUrl;
  }

  private resolve(p: Profile): Endpoint | undefined {
    if (p.noKey && localEndpoint(p.baseUrl)) return { baseUrl: p.baseUrl, apiKey: "" };
    if (p.secret) return { baseUrl: p.baseUrl, apiKey: openKey(p.baseUrl, p.secret) };
    if (this.canUseEnv(p.baseUrl)) return { baseUrl: p.baseUrl, apiKey: this.envKey };
    return undefined;
  }

  private draft(data: Data) {
    const baseUrl = normalizeEndpoint(data.baseUrl);
    const prior = data.id && data.id !== systemId ? this.find(data.id) : this.defaults;
    if (data.noKey === true) {
      if (!localEndpoint(baseUrl)) throw new LocalError("免密模式只支持本机模型服务");
      return { endpoint: { baseUrl, apiKey: "" }, noKey: true };
    }
    const apiKey = label(data.apiKey, 4096).replace(/^Bearer\s+/i, "");
    if (apiKey) return { endpoint: { baseUrl, apiKey }, noKey: false };
    if (prior.baseUrl === baseUrl && !prior.noKey) {
      const endpoint = this.resolve(prior);
      if (endpoint) return { endpoint, noKey: false, secret: prior.secret };
    }
    throw new LocalError("请为该服务地址填写 API Key，原密钥不会发送到其他地址。");
  }

  private apply(registry: Registry, endpoint?: Endpoint) {
    atomicWrite(this.file, registry);
    this.registry = registry;
    this.endpoint = endpoint;
    this.runtimes.clear();
    this.revision = randomUUID();
    return this.view();
  }

  async update(data: Data) {
    if (data.revision !== this.revision) throw new LocalError("模型配置已变更，请重新打开设置", 409);
    const { profiles, active } = this.registry;
    if (data.action === "reset") return this.apply({ profiles, active: systemId }, this.resolve(this.defaults));
    if (data.action === "delete") {
      const old = this.find(data.id);
      const remaining = profiles.filter(p => p !== old);
      return old.id === active
        ? this.apply({ profiles: remaining, active: systemId }, this.resolve(this.defaults))
        : this.apply({ profiles: remaining, active }, this.endpoint);
    }
    const { endpoint, noKey, secret } = this.draft(data);
    if (data.action === "list") return listModels(endpoint);
    const fields = form(data);
    const id = data.id && data.id !== systemId ? this.find(data.id).id : randomUUID();
    const profile: Profile = { ...fields, id, baseUrl: endpoint.baseUrl, noKey };
    if (data.action === "test") {
      const route = data.route;
      if (route !== "modelId" && route !== "directorModel" && route !== "authorModel")
        throw new LocalError("请选择测试用途");
      return checkConnection(connect(endpoint, routeId(profile, route), profile));
    }
    if (data.action !== "save") throw new LocalError("未知模型操作");
    if (profiles.some(p => p.id !== id && p.name === profile.name))
      throw new LocalError("已有同名方案，请起一个新名字");
    if (secret) profile.secret = secret;
    else if (!noKey && typeof data.apiKey === "string" && data.apiKey.trim())
      profile.secret = sealKey(endpoint.baseUrl, endpoint.apiKey);
    return this.apply({ profiles: [...profiles.filter(p => p.id !== id), profile], active: id }, endpoint);
  }
}
