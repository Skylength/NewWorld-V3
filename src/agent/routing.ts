import type { ModelConfig } from "./model.js";

export const DEFAULT_TEXT_MODEL = "gpt-6.1-sol";
export const DEFAULT_STRUCTURE_MODEL = "gpt-6-luna";
export const DEFAULT_BASE_URL = "https://api.openai.com/v1";

// The settings dialog needs the startup defaults even before a key is provided.
export function readModelSettings(env: Record<string, string | undefined> = process.env) {
  return {
    apiKey: env.LLM_API_KEY?.trim() || "",
    baseUrl: env.LLM_BASE_URL?.trim() || DEFAULT_BASE_URL,
    textId: env.LLM_TEXT_MODEL?.trim() || DEFAULT_TEXT_MODEL,
    structureId: env.LLM_STRUCTURE_MODEL?.trim() || DEFAULT_STRUCTURE_MODEL,
  };
}

/** Shared endpoint/credentials, separate model roles. Explicit role variables override defaults. */
export function resolveModelRoutes(env: Record<string, string | undefined> = process.env): {
  text: ModelConfig | undefined;
  structure: ModelConfig | undefined;
} {
  const { apiKey, baseUrl, textId, structureId } = readModelSettings(env);
  const shared = apiKey ? { apiKey, baseUrl } : undefined;
  return {
    text: shared ? { ...shared, modelId: textId } : undefined,
    structure: shared ? { ...shared, modelId: structureId } : undefined,
  };
}
