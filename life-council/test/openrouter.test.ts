// Exercises src/lib/openrouter.ts against a local server that mimics the OpenRouter API.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";

let server: http.Server; let mode = "ok"; const seen: { url: string; body: any; auth?: string }[] = [];
beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", () => {
      seen.push({ url: req.url!, body: raw ? JSON.parse(raw) : null, auth: req.headers.authorization });
      if (req.url!.endsWith("/models")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: [
          { id: "anthropic/claude-x", name: "Anthropic: Claude X", created: 3, pricing: { prompt: "0.000003", completion: "0.000015" } },
          { id: "anthropic/claude-huge", name: "Anthropic: Claude Huge", created: 4, pricing: { prompt: "0.000015", completion: "0.000075" } },
          { id: "openai/gpt-y", name: "OpenAI: GPT Y", created: 2, pricing: { prompt: "0.000001", completion: "0.000004" } },
          { id: "openai/text-embedding-3", name: "Embed", created: 5, pricing: { prompt: "0", completion: "0" } },
          { id: "someone/unknown", name: "Unknown", created: 1, pricing: { prompt: "0", completion: "0" } },
        ] }));
        return;
      }
      if (mode === "noreason" && req.url!.endsWith("/chat/completions") && JSON.parse(raw).reasoning?.enabled === false) { res.writeHead(400, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { code: 400, message: "Reasoning is mandatory for this model" } })); return; }
      if (mode === "credits") { res.writeHead(402, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { code: 402, message: "Insufficient credits" } })); return; }
      res.writeHead(200, { "content-type": "text/event-stream" });
      const chunks = mode === "filtered" ? [{ choices: [{ delta: {}, finish_reason: "content_filter" }] }] : ["Hi ", "from ", "Claude."].map((t) => ({ choices: [{ delta: { content: t } }] }));
      res.write(": OPENROUTER PROCESSING\n\n");
      for (const c of chunks) res.write("data: " + JSON.stringify(c) + "\n\n");
      res.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.OPENROUTER_API_KEY = "or-test"; process.env.GEMINI_API_KEY = "x";
});
afterAll(() => server.close());
const sig = () => new AbortController().signal;

describe("openrouter", () => {
  it("streams text through the shared LLM interface when a bot has a model", async () => {
    mode = "ok"; seen.length = 0; const { geminiLLM } = await import("@/lib/llm"); const got: string[] = [];
    const r = await geminiLLM().stream({ model: "anthropic/claude-x", system: "SYS", prompt: "P", tier: "default", maxTokens: 99, signal: sig(), onText: (d) => got.push(d) });
    expect(r).toEqual({ text: "Hi from Claude.", refused: false }); expect(got.length).toBe(3);
    const call = seen.find((x) => x.url.endsWith("/chat/completions"))!;
    expect(call.auth).toBe("Bearer or-test"); expect(call.body.model).toBe("anthropic/claude-x"); expect(call.body.stream).toBe(true);
    expect(call.body.messages[0]).toEqual({ role: "system", content: "SYS" }); expect(call.body.max_tokens).toBe(99);
  });
  it("caps the output reserved from OpenRouter so a low balance doesn't refuse the call", async () => {
    mode = "ok"; seen.length = 0; const { openRouterStream } = await import("@/lib/openrouter");
    await openRouterStream({ model: "anthropic/claude-x", system: "s", prompt: "p", maxTokens: 5000, signal: sig(), onText: () => {} });
    expect(seen.find((x) => x.url.endsWith("/chat/completions"))!.body.max_tokens).toBe(900);
  });
  it("asks reasoning models for no reasoning, steps down if rejected, and remembers what worked", async () => {
    const { openRouterStream } = await import("@/lib/openrouter"); const call = (m: string) => openRouterStream({ model: m, system: "s", prompt: "p", maxTokens: 10, signal: sig(), onText: () => {} });
    const bodies = () => seen.filter((x) => x.url.endsWith("/chat/completions")).map((x) => x.body.reasoning);
    mode = "ok"; seen.length = 0; await call("x-ai/grok-a"); expect(bodies()).toEqual([{ enabled: false }]);
    mode = "noreason"; seen.length = 0; await call("x-ai/grok-b"); expect(bodies()).toEqual([{ enabled: false }, { effort: "low", exclude: true }]);
    seen.length = 0; await call("x-ai/grok-b"); expect(bodies()).toEqual([{ effort: "low", exclude: true }]); // remembered
    mode = "ok"; seen.length = 0; await call("anthropic/claude-x"); expect(bodies()).toEqual([undefined]);
  });
  it("a content filter counts as a refusal", async () => {
    mode = "filtered"; const { openRouterStream } = await import("@/lib/openrouter");
    const r = await openRouterStream({ model: "openai/gpt-y", system: "s", prompt: "p", maxTokens: 10, signal: sig(), onText: () => {} });
    expect(r.refused).toBe(true);
  });
  it("out of credits maps to a clear message", async () => {
    mode = "credits"; const { openRouterStream } = await import("@/lib/openrouter"); const { errorCode } = await import("@/lib/llm");
    const e = await openRouterStream({ model: "openai/gpt-y", system: "s", prompt: "p", maxTokens: 10, signal: sig(), onText: () => {} }).catch((x) => x);
    expect(errorCode(e).code).toBe("credits");
  });
  it("model list: known vendors only, no embeddings, price cap applies", async () => {
    process.env.OPENROUTER_MAX_PRICE = "20"; delete process.env.OPENROUTER_MODELS; process.env.OPENROUTER_FAST_ONLY = "0";
    const { listOpenRouterModels } = await import("@/lib/openrouter"); const ms = await listOpenRouterModels();
    expect(ms.map((m) => m.id).sort()).toEqual(["anthropic/claude-x", "openai/gpt-y"]);
    expect(ms.find((m) => m.id === "anthropic/claude-x")).toMatchObject({ vendor: "Anthropic Claude", name: "Claude X", completionPerM: 15 });
  });
  it("fast filter: only quick, non-reasoning models are offered, but every model still works in chat", async () => {
    const { isFast } = await import("@/lib/openrouter");
    for (const id of ["google/gemini-3-flash", "google/gemini-2.5-flash-lite", "anthropic/claude-haiku-4.5", "openai/gpt-4.1-mini", "x-ai/grok-4-fast", "mistralai/mistral-small-3", "deepseek/deepseek-chat"]) expect(isFast(id), id).toBe(true);
    for (const id of ["anthropic/claude-sonnet-4.5", "openai/gpt-5", "google/gemini-2.5-pro", "x-ai/grok-4", "deepseek/deepseek-r1", "openai/o3-mini", "google/gemini-2.5-flash-thinking", "openai/gpt-5-nano"]) expect(isFast(id), id).toBe(false);
  });
  it("model list: the owner's exact list wins", async () => {
    process.env.OPENROUTER_MODELS = "anthropic/claude-huge";
    const { listOpenRouterModels } = await import("@/lib/openrouter"); const ms = await listOpenRouterModels();
    expect(ms.map((m) => m.id)).toEqual(["anthropic/claude-huge"]); delete process.env.OPENROUTER_MODELS;
  });
});
