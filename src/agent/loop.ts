import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import { awaitWithSignal } from "./abort.js";
import { terminatedStream, type PiModelRuntime } from "./runtime.js";

export interface TurnTrace {
  model?: string;
  outputLimit?: number;
  temperature?: number;
  offered?: string[];
  input: string;
  tools: string[];
  requests: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheRead: number | null;
  durationMs: number;
}

type Outcome = { kind: "text"; text: string } | { kind: "tool"; name: string; value: unknown };

// Do not relay a gateway response body (which can echo a credential) to the
// browser, save file or trace.
export function providerProblem(message: string): string {
  if (/401|403|api.key|unauthori[sz]ed|鉴权/i.test(message)) return "鉴权失败，请检查 API Key 和模型权限。";
  if (/404|not found|model_not_found|模型不存在/i.test(message))
    return "模型不存在或接口路径错误，请检查服务地址和模型 ID。";
  if (/429|rate.limit|限流/i.test(message)) return "服务限流或额度不足，请检查服务商配额。";
  if (/400|422|unsupported|不支持/i.test(message)) return "模型不支持当前请求参数，请检查工具调用、温度和输出上限。";
  if (/time[d ]?out|超时/i.test(message)) return "模型服务响应超时。";
  if (/\b5\d\d\b|服务端异常/.test(message)) return "模型服务端异常，请稍后再试。";
  if (/工具|tool/i.test(message)) return "模型未完成有效的工具调用，请检查模型兼容性。";
  return "模型连接或响应异常，请检查服务地址和网络。";
}
interface Invocation {
  runtime: PiModelRuntime;
  systemPrompt: string;
  input: string;
  tools?: AgentTool[];
  singleRequest?: boolean;
  trace: TurnTrace;
  signal: AbortSignal;
  checkpoint: () => void;
  stream?: (text: string) => void;
}

// Only an explicit terminal tool can supply a decision. Queries may feed one
// more request. This runner knows neither the subject nor the world it acts in.
export async function runPi({
  runtime,
  systemPrompt,
  input,
  tools = [],
  singleRequest,
  trace,
  signal,
  checkpoint,
  stream,
}: Invocation): Promise<Outcome> {
  const started = performance.now();
  const maxRequests = tools.length && !singleRequest ? 2 : 1;
  const limit = runtime.outputLimit ?? 1024;
  trace.model = runtime.model.id;
  trace.outputLimit = limit;
  if (runtime.temperature !== undefined) trace.temperature = runtime.temperature;
  trace.offered = tools.map(t => t.name);
  trace.input = systemPrompt + "\n" + input;
  let terminal: Outcome | undefined;
  let error = "",
    partial = "",
    metered = 0;
  const agent = new Agent({
    initialState: { model: runtime.model, systemPrompt, tools, thinkingLevel: "off" },
    toolExecution: "sequential",
    streamFn(model, context, options) {
      if (signal.aborted) return terminatedStream(model, "aborted", "操作已停止");
      if (trace.requests >= maxRequests || JSON.stringify(context).length > 24000) {
        error = "请求次数或上下文达到上限";
        return terminatedStream(model, "error", error);
      }
      trace.requests++;
      checkpoint();
      return runtime.streamSimple(model, context, {
        ...options,
        maxTokens: limit,
        maxRetries: 0,
        ...(runtime.temperature === undefined ? {} : { temperature: runtime.temperature }),
      });
    },
    beforeToolCall: async ({ toolCall }) => {
      if (trace.tools.length >= 3 || signal.aborted || terminal) {
        error = "超过工具上限、行动已结束或已取消";
        return { block: true, terminate: true, reason: error };
      }
      trace.tools.push(toolCall.name);
      return undefined;
    },
    afterToolCall: async ({ toolCall, result, isError }) => {
      if (result.terminate && !isError) terminal = { kind: "tool", name: toolCall.name, value: result.details };
      return undefined;
    },
    finishTurn: async ({ message, toolResults }) => {
      if (toolResults.some(r => r.isError)) error ||= "工具调用未通过校验";
      if (terminal && toolResults.length !== 1) error = "不能在同一次请求中同时查询和行动";
      if (trace.requests >= maxRequests && message.content.some(b => b.type === "toolCall") && !terminal)
        error ||= "已用完本次请求额度";
      if (error || terminal) return { action: "end" };
      return undefined;
    },
  });
  const stop = () => agent.abort();
  signal.addEventListener("abort", stop, { once: true });
  const unsub = agent.subscribe(ev => {
    if (signal.aborted) return;
    if (ev.type === "message_start" && ev.message.role === "assistant") partial = "";
    if (stream && ev.type === "message_update" && ev.assistantMessageEvent.type === "text_delta") {
      partial += ev.assistantMessageEvent.delta;
      stream(partial);
    }
    if (ev.type === "message_end" && ev.message.role === "assistant" && ev.message.usage.totalTokens > 0) {
      const u = ev.message.usage;
      metered++;
      trace.inputTokens = (trace.inputTokens ?? 0) + u.input;
      trace.outputTokens = (trace.outputTokens ?? 0) + u.output;
      trace.cacheRead = (trace.cacheRead ?? 0) + u.cacheRead;
    }
  });
  try {
    await awaitWithSignal(signal, () => agent.prompt(input));
    signal.throwIfAborted();
    const msg = [...agent.state.messages].reverse().find((m): m is AssistantMessage => m.role === "assistant");
    if (
      msg?.stopReason === "length" ||
      (!terminal && error && (trace.outputTokens ?? 0) === limit && trace.requests === 1)
    ) {
      throw new Error("模型输出达到长度上限，本次未保存。请精简要求后重试。");
    }
    if (error || !msg || !["stop", "toolUse"].includes(msg.stopReason))
      throw new Error(error || providerProblem(msg?.errorMessage ?? ""));
    if (terminal) return terminal;
    const text = msg.content
      .filter(b => b.type === "text")
      .map(b => b.text)
      .join("")
      .trim();
    if (msg.stopReason !== "stop" || !text) throw new Error("没有得到完整回应");
    return { kind: "text", text };
  } finally {
    if (metered !== trace.requests) trace.inputTokens = trace.outputTokens = trace.cacheRead = null;
    trace.durationMs = Math.round(performance.now() - started);
    unsub();
    signal.removeEventListener("abort", stop);
  }
}
