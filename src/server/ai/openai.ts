import "server-only";

import { z } from "zod";
import {
  ENV_KEYS,
  getOpenAiModel,
  getOpenAiUsdPerMtok,
  getUsdKrw,
} from "@/lib/env";
import { isProductionRuntime } from "@/lib/runtime";
import type { OpenAiResponseFormat } from "@/lib/ai-output-schema";

export const PROVIDER_TIMEOUT_MS = 45_000;
export const MAX_COMPLETION_TOKENS = 16_000;

type OpenAiFailureStage =
  | "request"
  | "empty_content"
  | "length"
  | "json_parse"
  | "schema_validate"
  | "timeout"
  | "network";

export class OpenAiCallError extends Error {
  readonly stage: OpenAiFailureStage;
  readonly spentKrw: number | null;

  constructor(
    code:
      "provider_unavailable" | "provider_error" | "provider_empty" | "validate",
    stage: OpenAiFailureStage,
    spentKrw: number | null = 0,
  ) {
    super(code);
    this.name = "OpenAiCallError";
    this.stage = stage;
    this.spentKrw = spentKrw;
  }
}

function getOpenAiApiKey(): string | null {
  return process.env[ENV_KEYS.openaiApiKey] || null;
}

type ProviderCallResult<T> = {
  data: T;
  spentKrw: number | null;
};

type ChatMessage = { role: string; content: string };
type OptionalParams = { reasoning: boolean; maxTokens: boolean };

const DEFAULT_PARAMS: OptionalParams = { reasoning: true, maxTokens: true };

export function buildChatCompletionBody(
  messages: ChatMessage[],
  responseFormat: OpenAiResponseFormat,
  options: OptionalParams = DEFAULT_PARAMS,
  completionLimit = MAX_COMPLETION_TOKENS,
) {
  return {
    model: getOpenAiModel(),
    messages,
    response_format: responseFormat,
    ...(options.reasoning ? { reasoning_effort: "low" as const } : {}),
    ...(options.maxTokens ? { max_completion_tokens: completionLimit } : {}),
  };
}

function safeToken(value: unknown, max = 80) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_.-]{1,80}$/.test(value)) {
    return undefined;
  }
  return value.slice(0, max);
}

function logOpenAiFailure(detail: {
  stage: OpenAiFailureStage;
  status?: number;
  errorCode?: string;
  errorType?: string;
  finishReason?: string | null;
  contentLength?: number;
  issues?: { path: string; code: string }[];
  param?: string;
  refused?: boolean;
  env?: string;
  modelEnv?: string;
  modelConfigured?: boolean;
}) {
  const payload: Record<string, unknown> = {
    stage: detail.stage,
    model: getOpenAiModel(),
  };
  if (typeof detail.status === "number") payload.status = detail.status;
  if (detail.errorCode) payload.errorCode = detail.errorCode;
  if (detail.errorType) payload.errorType = detail.errorType;
  if (detail.finishReason !== undefined)
    payload.finishReason = detail.finishReason;
  if (typeof detail.contentLength === "number") {
    payload.contentLength = detail.contentLength;
  }
  if (detail.issues) payload.issues = detail.issues;
  if (detail.param) payload.param = detail.param;
  if (detail.refused !== undefined) payload.refused = detail.refused;
  if (detail.env) payload.env = detail.env;
  if (detail.modelEnv) payload.modelEnv = detail.modelEnv;
  if (detail.modelConfigured !== undefined) {
    payload.modelConfigured = detail.modelConfigured;
  }
  console.error("openai_call_failed", JSON.stringify(payload));
}

function zodIssues(error: z.ZodError) {
  return error.issues.slice(0, 8).map((issue) => ({
    path:
      issue.path
        .map(String)
        .join(".")
        .replace(/[^A-Za-z0-9_.]/g, "") || "unknown",
    code: safeToken(issue.code, 40) ?? "invalid",
  }));
}

function omittedParams(options: OptionalParams, param: string | undefined) {
  if (param === "reasoning_effort" && options.reasoning) {
    return { ...options, reasoning: false };
  }
  if (
    (param === "max_completion_tokens" || param === "max_tokens") &&
    options.maxTokens
  ) {
    return { ...options, maxTokens: false };
  }
  return null;
}

async function readProviderError(response: Response) {
  try {
    const errJson = (await response.json()) as {
      error?: { code?: unknown; type?: unknown; param?: unknown };
    };
    return {
      errorCode: safeToken(errJson.error?.code),
      errorType: safeToken(errJson.error?.type),
      param: safeToken(errJson.error?.param),
    };
  } catch {
    return {};
  }
}

type LiveResponse = {
  content: string;
  spentKrw: number | null;
  finishReason: string | null;
  contentLength: number;
};

type RequestOptions = {
  signal?: AbortSignal;
  allowParameterFallback?: boolean;
  completionLimit?: number;
};

async function callOpenAi(
  messages: ChatMessage[],
  responseFormat: OpenAiResponseFormat,
  options: OptionalParams = DEFAULT_PARAMS,
  attempt = 0,
  requestOptions: RequestOptions = {},
): Promise<LiveResponse | null> {
  if (requestOptions.signal?.aborted) {
    throw new OpenAiCallError("provider_error", "timeout");
  }
  const key = getOpenAiApiKey();
  if (!key) {
    if (isProductionRuntime()) {
      logOpenAiFailure({
        stage: "request",
        errorCode: "missing_api_key",
        env: ENV_KEYS.openaiApiKey,
        modelEnv: ENV_KEYS.openaiModel,
        modelConfigured: Boolean(process.env[ENV_KEYS.openaiModel]),
      });
      throw new OpenAiCallError("provider_unavailable", "request");
    }
    return null;
  }
  let response: Response;
  const timeout = AbortSignal.timeout(PROVIDER_TIMEOUT_MS);
  try {
    response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        buildChatCompletionBody(
          messages,
          responseFormat,
          options,
          requestOptions.completionLimit,
        ),
      ),
      signal: requestOptions.signal
        ? AbortSignal.any([requestOptions.signal, timeout])
        : timeout,
    });
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    const stage = timedOut ? "timeout" : "network";
    logOpenAiFailure({ stage, errorCode: stage });
    throw new OpenAiCallError("provider_error", stage, null);
  }
  if (!response.ok) {
    const providerError = await readProviderError(response);
    const next = omittedParams(options, providerError.param);
    if (
      next &&
      attempt < 2 &&
      requestOptions.allowParameterFallback !== false
    ) {
      console.error(
        "openai_param_omitted",
        JSON.stringify({
          param: providerError.param,
          status: response.status,
          errorCode: providerError.errorCode,
          errorType: providerError.errorType,
          model: getOpenAiModel(),
        }),
      );
      return callOpenAi(
        messages,
        responseFormat,
        next,
        attempt + 1,
        requestOptions,
      );
    }
    logOpenAiFailure({
      stage: "request",
      status: response.status,
      errorCode: providerError.errorCode,
      errorType: providerError.errorType,
      param: providerError.param,
    });
    throw new OpenAiCallError(
      "provider_error",
      "request",
      response.status >= 500 ? null : 0,
    );
  }
  const json = (await response.json().catch(() => null)) as {
    choices?: {
      finish_reason?: unknown;
      message?: { content?: unknown; refusal?: unknown };
    }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  } | null;
  if (!json) {
    logOpenAiFailure({ stage: "json_parse" });
    throw new OpenAiCallError("validate", "json_parse", null);
  }
  const spentKrw = estimateKrwFromUsage(json.usage);
  const choice = json.choices?.[0];
  const message = choice?.message;
  const content = messageText(message?.content) ?? "";
  const finishReason = safeToken(choice?.finish_reason) ?? null;
  if (finishReason === "length") {
    logOpenAiFailure({
      stage: "length",
      finishReason,
      contentLength: content.length,
    });
    throw new OpenAiCallError("provider_empty", "length", spentKrw);
  }
  if (!content || message?.refusal) {
    logOpenAiFailure({
      stage: "empty_content",
      finishReason,
      contentLength: 0,
      refused: Boolean(message?.refusal),
    });
    throw new OpenAiCallError("provider_empty", "empty_content", spentKrw);
  }
  return {
    content,
    spentKrw,
    finishReason,
    contentLength: content.length,
  };
}

function messageText(content: unknown) {
  if (typeof content === "string" && content.trim()) return content;
  if (!Array.isArray(content)) return null;
  const text = content
    .map((part) => {
      if (typeof part === "string") return part;
      if (
        part &&
        typeof part === "object" &&
        "text" in part &&
        typeof (part as { text?: unknown }).text === "string"
      ) {
        return (part as { text: string }).text;
      }
      return "";
    })
    .join("")
    .trim();
  return text || null;
}

function parseJsonContent(content: string) {
  const trimmed = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const candidates = [trimmed];
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) candidates.push(trimmed.slice(start, end + 1));
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      // 다음 후보를 시도한다.
    }
  }
  throw new Error("json_parse");
}

function parseModelOutput<T>(live: LiveResponse, schema: z.ZodType<T>): T {
  let parsed: unknown;
  try {
    parsed = parseJsonContent(live.content);
  } catch {
    logOpenAiFailure({
      stage: "json_parse",
      finishReason: live.finishReason,
      contentLength: live.contentLength,
    });
    throw new OpenAiCallError("validate", "json_parse", live.spentKrw);
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    logOpenAiFailure({
      stage: "schema_validate",
      finishReason: live.finishReason,
      contentLength: live.contentLength,
      issues: zodIssues(result.error),
    });
    throw new OpenAiCallError("validate", "schema_validate", live.spentKrw);
  }
  return result.data;
}

export async function requestOpenAiStructured<T>(
  messages: ChatMessage[],
  responseFormat: OpenAiResponseFormat,
  schema: z.ZodType<T>,
  options?: RequestOptions,
): Promise<ProviderCallResult<T>> {
  const live = await callOpenAi(
    messages,
    responseFormat,
    DEFAULT_PARAMS,
    0,
    options,
  );
  if (!live) throw new OpenAiCallError("provider_unavailable", "request");
  return { data: parseModelOutput(live, schema), spentKrw: live.spentKrw };
}

function estimateKrwFromUsage(usage?: {
  prompt_tokens?: number;
  completion_tokens?: number;
}) {
  if (
    !usage ||
    typeof usage.prompt_tokens !== "number" ||
    !Number.isSafeInteger(usage.prompt_tokens) ||
    usage.prompt_tokens < 0 ||
    typeof usage.completion_tokens !== "number" ||
    !Number.isSafeInteger(usage.completion_tokens) ||
    usage.completion_tokens < 0
  ) {
    return null;
  }
  const rates = getOpenAiUsdPerMtok();
  const usd =
    (usage.prompt_tokens * rates.input +
      usage.completion_tokens * rates.output) /
    1_000_000;
  return Math.max(1, Math.ceil(usd * getUsdKrw()));
}
