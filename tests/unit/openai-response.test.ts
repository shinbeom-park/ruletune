import { afterEach, describe, expect, it, vi } from "vitest";

import { z } from "zod";
import { openAiResponseFormat } from "@/lib/ai-output-schema";
import {
  MAX_COMPLETION_TOKENS,
  requestOpenAiStructured,
  buildChatCompletionBody,
} from "@/server/ai/openai";

const originalFetch = globalThis.fetch;

const schema = z.strictObject({ answer: z.string() });
const format = openAiResponseFormat(schema, "compare_answer");
const fixture = { answer: "비교 답변" };

function requestAnswer(input: string) {
  return requestOpenAiStructured(
    [{ role: "user", content: input }],
    format,
    schema,
  );
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function completion(content: unknown, finishReason = "stop") {
  return jsonResponse({
    choices: [{ finish_reason: finishReason, message: { content } }],
    usage: { prompt_tokens: 10, completion_tokens: 20 },
  });
}

function loggedText(error: { mock: { calls: unknown[][] } }) {
  return error.mock.calls
    .map((call) => call.map((part) => String(part)).join(" "))
    .join("\n");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  globalThis.fetch = originalFetch;
});

describe("OpenAI 요청과 응답", () => {
  it("chat completions 본문은 strict json_schema와 low reasoning만 보낸다", () => {
    const body = buildChatCompletionBody(
      [
        { role: "system", content: "Return JSON." },
        { role: "user", content: "지침" },
      ],
      format,
    );
    expect(body.model).toBe("gpt-6.2-sol");
    expect(body.response_format).toEqual(format);
    expect(body.reasoning_effort).toBe("low");
    expect(body.max_completion_tokens).toBe(MAX_COMPLETION_TOKENS);
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("top_p");
    expect(body).not.toHaveProperty("max_tokens");
    expect(body).not.toHaveProperty("logprobs");
    expect(body).not.toHaveProperty("top_logprobs");
    expect(Object.keys(body).sort()).toEqual([
      "max_completion_tokens",
      "messages",
      "model",
      "reasoning_effort",
      "response_format",
    ]);
  });

  it("운영에서 키가 없으면 stage와 환경변수 이름만 로그한다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("OPENAI_API_KEY", "");
    await expect(requestAnswer("존댓말로 답해 주세요.")).rejects.toThrow(
      "provider_unavailable",
    );
    const logged = loggedText(error);
    expect(logged).toContain("openai_call_failed");
    expect(logged).toContain('"stage":"request"');
    expect(logged).toContain("missing_api_key");
    expect(logged).toContain("OPENAI_API_KEY");
    expect(logged).toContain("OPENAI_MODEL");
    expect(logged).not.toMatch(/sk\x2d/);
  });

  it("4xx는 stage request와 status·errorCode만 남긴다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-not-a-secret");
    vi.stubEnv("OPENAI_MODEL", "gpt-6.2-sol");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        expect(body.temperature).toBeUndefined();
        expect(body.response_format).toMatchObject({
          type: "json_schema",
          json_schema: { strict: true, name: "compare_answer" },
        });
        return jsonResponse(
          {
            error: {
              code: "unsupported_parameter",
              type: "invalid_request_error",
              message: "do-not-log-this-body",
            },
          },
          400,
        );
      }),
    );
    await expect(requestAnswer("존댓말로 답해 주세요.")).rejects.toThrow(
      "provider_error",
    );
    const logged = loggedText(error);
    expect(logged).toContain("openai_call_failed");
    expect(logged).toContain('"stage":"request"');
    expect(logged).toContain("unsupported_parameter");
    expect(logged).toContain('"status":400');
    expect(logged).not.toContain("do-not-log-this-body");
    expect(logged).not.toContain("test-not-a-secret");
    expect(logged).not.toContain("존댓말로");
  });

  it("reasoning_effort가 거절되면 그 필드만 빼고 한 번 더 호출한다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-not-a-secret");
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        bodies.push(body);
        if (bodies.length === 1) {
          return jsonResponse(
            {
              error: {
                code: "unsupported_parameter",
                type: "invalid_request_error",
                param: "reasoning_effort",
                message: "do-not-log-this-body",
              },
            },
            400,
          );
        }
        return completion(JSON.stringify(fixture));
      }),
    );
    const result = await requestAnswer("항상 존댓말로 답해 주세요.");
    expect(bodies[0]?.reasoning_effort).toBe("low");
    expect(bodies[1]?.reasoning_effort).toBeUndefined();
    expect(bodies[1]?.max_completion_tokens).toBe(MAX_COMPLETION_TOKENS);
    expect(result.data).toEqual(fixture);
    const logged = loggedText(error);
    expect(logged).toContain("openai_param_omitted");
    expect(logged).toContain("reasoning_effort");
    expect(logged).not.toContain("do-not-log-this-body");
    expect(logged).not.toContain("openai_call_failed");
  });

  it("max_completion_tokens가 거절되면 그 필드만 빼고 다시 호출한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-not-a-secret");
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        bodies.push(body);
        if (bodies.length === 1) {
          return jsonResponse(
            {
              error: {
                param: "max_completion_tokens",
                code: "unsupported_parameter",
              },
            },
            400,
          );
        }
        return completion(JSON.stringify(fixture));
      }),
    );
    const result = await requestAnswer("비교 질문");
    expect(bodies[1]?.max_completion_tokens).toBeUndefined();
    expect(bodies[1]?.reasoning_effort).toBe("low");
    expect(result.data).toEqual(fixture);
  });

  it("코드 블록에서 스키마에 맞는 응답을 추출한다", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-not-a-secret");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return completion("```json\n" + JSON.stringify(fixture) + "\n```");
      }),
    );
    const result = await requestAnswer("항상 존댓말로 답해 주세요.");
    expect(result.data).toEqual(fixture);
    expect(result.spentKrw).toBeGreaterThan(0);
  });

  it("응답 필드가 스키마와 다르면 zod path와 code만 로그하고 실패한다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-not-a-secret");
    const payload = { answer: ["말투는"] };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => completion(JSON.stringify(payload))),
    );
    await expect(requestAnswer("항상 존댓말로 답해 주세요.")).rejects.toThrow(
      "validate",
    );
    const logged = loggedText(error);
    expect(logged).toContain('"stage":"schema_validate"');
    expect(logged).toContain("answer");
    expect(logged).toContain("invalid_type");
    expect(logged).toContain('"finishReason":"stop"');
    expect(logged).not.toContain("말투는");
    expect(logged).not.toContain("하나만");
  });

  it("JSON이 아니면 json_parse만 로그한다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-not-a-secret");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => completion("not-json-and-no-object")),
    );
    await expect(requestAnswer("비밀 지침 본문")).rejects.toThrow("validate");
    const logged = loggedText(error);
    expect(logged).toContain('"stage":"json_parse"');
    expect(logged).not.toContain("not-json");
    expect(logged).not.toContain("비밀 지침");
  });

  it("finish_reason이 length면 잘린 본문을 성공으로 보지 않는다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-not-a-secret");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => completion('{"questions":[{"id":"q"', "length")),
    );
    await expect(requestAnswer("비밀 지침 본문")).rejects.toThrow(
      "provider_empty",
    );
    const logged = loggedText(error);
    expect(logged).toContain('"stage":"length"');
    expect(logged).toContain('"finishReason":"length"');
    expect(logged).toContain("contentLength");
    expect(logged).not.toContain("questions");
    expect(logged).not.toContain("비밀 지침");
  });

  it("빈 content와 거절 문구는 본문 없이 empty_content로 남긴다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-not-a-secret");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          choices: [
            {
              finish_reason: "stop",
              message: { content: "", refusal: "secret refusal text" },
            },
          ],
        }),
      ),
    );
    await expect(requestAnswer("비밀 지침 본문")).rejects.toThrow(
      "provider_empty",
    );
    const logged = loggedText(error);
    expect(logged).toContain('"stage":"empty_content"');
    expect(logged).toContain('"refused":true');
    expect(logged).not.toContain("secret refusal");
    expect(logged).not.toContain("비밀 지침");
  });

  it("타임아웃과 네트워크 오류도 stage를 남긴다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-not-a-secret");
    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw timeout;
      }),
    );
    await expect(requestAnswer("비밀 지침 본문")).rejects.toThrow(
      "provider_error",
    );
    expect(loggedText(error)).toContain('"stage":"timeout"');

    error.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("socket");
      }),
    );
    await expect(requestAnswer("비밀 지침 본문")).rejects.toThrow(
      "provider_error",
    );
    const logged = loggedText(error);
    expect(logged).toContain('"stage":"network"');
    expect(logged).not.toContain("socket");
  });
});
