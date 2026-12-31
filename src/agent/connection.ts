import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";
import { LocalError } from "../local/http.js";
import { providerProblem, runPi, type TurnTrace } from "./loop.js";
import { createPiModel } from "./model.js";
import type { PiModelRuntime } from "./runtime.js";

export interface Endpoint {
  baseUrl: string;
  apiKey: string;
}
export interface Generation {
  temperature: number | null;
  maxTokens: number;
}

export function normalizeEndpoint(input: unknown): string {
  if (typeof input !== "string" || !input.trim() || input.length > 1000) throw new LocalError("请填写模型服务地址");
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new LocalError("请填写包含 http:// 或 https:// 的完整地址");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new LocalError("服务地址只支持 HTTP(S)，不可包含账号、查询参数或片段。密钥请单独填写。");
  }
  return url.href.replace(/\/+$/, "").replace(/\/chat\/completions$/i, "");
}

export function localEndpoint(baseUrl: string) {
  const host = new URL(baseUrl).hostname;
  return host === "localhost" || host === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(host);
}

// Even the connection check uses the same Pi adapter and transport as play.
// An unauthenticated local server must not receive environment credentials.
export function connect(endpoint: Endpoint, modelId: string, options: Generation): PiModelRuntime {
  const runtime = createPiModel({ ...endpoint, apiKey: endpoint.apiKey || "local", modelId });
  return {
    model: runtime.model,
    outputLimit: options.maxTokens,
    ...(options.temperature === null ? {} : { temperature: options.temperature }),
    streamSimple(model, context, opts) {
      return runtime.streamSimple(model, context, {
        ...opts,
        fetch: async (input, init) => {
          const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
          if (!endpoint.apiKey) headers.delete("authorization");
          return fetch(input, { ...init, headers, redirect: "error" });
        },
      });
    },
  };
}

export async function listModels(endpoint: Endpoint) {
  const signal = AbortSignal.timeout(12000);
  try {
    const res = await fetch(endpoint.baseUrl + "/models", {
      signal,
      redirect: "error",
      headers: endpoint.apiKey ? { Authorization: "Bearer " + endpoint.apiKey } : {},
    });
    if (!res.ok) throw new LocalError(providerProblem(String(res.status)));
    const data = await res.json();
    if (!Array.isArray(data?.data)) throw new LocalError("服务没有返回标准模型列表，可以直接填写模型 ID。");
    const ids: string[] = data.data
      .map((x: { id?: unknown }) => x?.id)
      .filter(
        (v: unknown) =>
          typeof v === "string" && v.length <= 200 && v.trim() && (!endpoint.apiKey || !v.includes(endpoint.apiKey)),
      );
    return { models: [...new Set(ids)].sort() };
  } catch (err) {
    if (err instanceof LocalError) throw err;
    throw new LocalError(signal.aborted ? "获取模型列表超时" : "无法读取模型列表，请检查地址，或直接填写模型 ID。");
  }
}

const ready: AgentTool = {
  name: "ready",
  label: "连接检查",
  description: "确认工具调用可用。",
  parameters: Type.Object({}, { additionalProperties: false }),
  async execute() {
    return { content: [{ type: "text", text: "ok" }], details: null, terminate: true };
  },
};

export async function checkConnection(runtime: PiModelRuntime) {
  const trace: TurnTrace = {
    input: "",
    tools: [],
    requests: 0,
    inputTokens: null,
    outputTokens: null,
    cacheRead: null,
    durationMs: 0,
  };
  const signal = AbortSignal.timeout(30000);
  try {
    const result = await runPi({
      runtime: { ...runtime, outputLimit: 128 },
      trace,
      signal,
      singleRequest: true,
      checkpoint: () => {},
      tools: [ready],
      systemPrompt: "这是一次独立连接检查。请只调用一次 ready 工具，不输出文字。",
      input: "检查连接",
    });
    return {
      model: trace.model,
      durationMs: trace.durationMs,
      tool: result.kind === "tool" && result.name === "ready",
    };
  } catch (err) {
    if (signal.aborted) throw new LocalError("连接测试超过 30 秒，请检查服务和模型响应时间。");
    throw new LocalError(providerProblem(err instanceof Error ? err.message : ""));
  }
}
