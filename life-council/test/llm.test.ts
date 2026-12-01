// Exercises src/lib/llm.ts against a local server that mimics the Gemini REST API.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";

let server: http.Server; const seen: { url: string; body: any }[] = []; let mode = "ok"; let stalls = 0;
beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", () => {
      const body = raw ? JSON.parse(raw) : {}; seen.push({ url: req.url!, body });
      if (mode === "badkey") { res.writeHead(400, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } })); return; }
      if (mode === "nothinking" && body.generationConfig?.thinkingConfig) { res.writeHead(400, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { code: 400, message: "thinking_level is not supported for this model.", status: "INVALID_ARGUMENT" } })); return; }
      if (req.url!.includes(":streamGenerateContent") && (mode === "stall-once" ? stalls++ < 1 : mode === "stall")) return; // never answers
      if (req.url!.includes(":streamGenerateContent")) {
        res.writeHead(200, { "content-type": "text/event-stream" });
        const parts = mode === "blocked" ? [{ candidates: [{ finishReason: "SAFETY" }] }] : ["Hello ", "from ", "Gemini."].map((t, i, a) => ({ candidates: [{ content: { role: "model", parts: [{ text: t }] }, ...(i === a.length - 1 ? { finishReason: "STOP" } : {}) }] }));
        let i = 0; const tick = () => { if (i < parts.length) { res.write("data: " + JSON.stringify(parts[i++]) + "\r\n\r\n"); setTimeout(tick, mode === "slow" ? 200 : 5); } else res.end(); }; tick();
      } else {
        const props = body.generationConfig?.responseJsonSchema?.properties || {};
        const json = props.crisis ? { crisis: false, speakers: ["b"] }
          : props.bots ? { name: "Move council", purpose: "Decide on Singapore", bots: [{ name: "Planner", tagline: "Numbers", persona: "You are practical.", style: "brief" }] }
          : props.persona && props.tagline && !props.summary ? { tagline: "Kind and blunt", persona: "You are Grandma Rosa." }
          : { summary: "S", agreements: ["a"], disagreements: [], options: [], nextSteps: ["n"], disclaimer: "" };
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: mode === "garbage" ? "not json" : JSON.stringify(json) }] }, finishReason: "STOP" }] }));
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.GEMINI_API_KEY = "test-key"; process.env.GEMINI_MODEL = "main-model"; process.env.GEMINI_MODEL_FAST = "fast-model";
});
afterAll(() => server.close());
const llm = async () => (await import("@/lib/llm")).geminiLLM();
const sig = () => new AbortController().signal;

describe("gemini llm", () => {
  it("fast only by default: every tier uses the fast model at low thinking", async () => {
    mode = "ok"; seen.length = 0; delete process.env.GEMINI_ALLOW_SLOW;
    for (const tier of ["quick", "default", "complex"] as const) await (await llm()).stream({ system: "S", prompt: "P", tier, maxTokens: 50, signal: sig(), onText: () => {} });
    for (const s of seen) { expect(s.url).toContain("models/fast-model:"); expect(s.body.generationConfig.thinkingConfig.thinkingLevel).toBe("LOW"); }
  });
  it("streams text with system instruction, model and thinking level by tier (GEMINI_ALLOW_SLOW=1)", async () => {
    process.env.GEMINI_ALLOW_SLOW = "1";
    mode = "ok"; seen.length = 0; const deltas: string[] = [];
    const r = await (await llm()).stream({ system: "SYS", prompt: "P", tier: "complex", maxTokens: 100, signal: sig(), onText: (d) => deltas.push(d) });
    expect(r).toEqual({ text: "Hello from Gemini.", refused: false }); expect(deltas.length).toBe(3);
    const s = seen[0]; expect(s.url).toContain("models/main-model:streamGenerateContent");
    expect(s.body.systemInstruction.parts[0].text).toBe("SYS"); expect(s.body.generationConfig.thinkingConfig.thinkingLevel).toBe("HIGH");
    expect(s.body.generationConfig.maxOutputTokens).toBe(100);
  });
  it("fast tier uses the fast model with low thinking", async () => {
    process.env.GEMINI_ALLOW_SLOW = "1";
    mode = "ok"; seen.length = 0;
    await (await llm()).stream({ system: "S", prompt: "P", tier: "quick", maxTokens: 50, signal: sig(), onText: () => {} });
    expect(seen[0].url).toContain("models/fast-model:"); expect(seen[0].body.generationConfig.thinkingConfig.thinkingLevel).toBe("LOW");
  });
  it("a stalled first request is stopped and retried once", async () => {
    process.env.FIRST_WORD_TIMEOUT_MS = "80"; mode = "stall-once"; stalls = 0; seen.length = 0;
    const r = await (await llm()).stream({ system: "S", prompt: "P", tier: "quick", maxTokens: 50, signal: sig(), onText: () => {} });
    expect(r.text).toBe("Hello from Gemini."); expect(seen.filter((x) => x.url.includes(":streamGenerateContent")).length).toBe(2);
    delete process.env.FIRST_WORD_TIMEOUT_MS;
  });
  it("gives up with a timeout error after the retry also stalls", async () => {
    process.env.FIRST_WORD_TIMEOUT_MS = "60"; mode = "stall";
    await expect((await llm()).stream({ system: "S", prompt: "P", tier: "quick", maxTokens: 50, signal: sig(), onText: () => {} })).rejects.toMatchObject({ code: "timeout" });
    delete process.env.FIRST_WORD_TIMEOUT_MS; mode = "ok";
  });
  it("a safety block is reported as a refusal", async () => {
    mode = "blocked"; const r = await (await llm()).stream({ system: "S", prompt: "P", tier: "default", maxTokens: 50, signal: sig(), onText: () => {} });
    expect(r.refused).toBe(true);
  });
  it("retries without thinking when the model rejects it", async () => {
    mode = "nothinking"; seen.length = 0;
    const r = await (await llm()).stream({ system: "S", prompt: "P", tier: "default", maxTokens: 50, signal: sig(), onText: () => {} });
    expect(r.text).toBe("Hello from Gemini."); expect(seen.length).toBe(2); expect(seen[1].body.generationConfig.thinkingConfig).toBeUndefined();
  });
  it("speaker check and summary return validated JSON via JSON mode", async () => {
    mode = "ok"; seen.length = 0; const l = await llm();
    expect(await l.pick("pick", sig())).toEqual({ crisis: false, speakers: ["b"] });
    expect(seen[0].body.generationConfig.responseMimeType).toBe("application/json");
    expect((await l.summarize("sum", sig())).summary).toBe("S");
  });
  it("drafts a council and writes a persona with JSON mode", async () => {
    mode = "ok"; const l = await llm();
    const d = await l.draftCouncil("p", sig()); expect(d.bots[0].name).toBe("Planner");
    const p = await l.writePersona("p", sig()); expect(p.persona).toContain("Grandma");
  });
  it("bad JSON falls back safely", async () => {
    mode = "garbage"; const l = await llm();
    expect(await l.pick("pick", sig())).toEqual({ crisis: false, speakers: [] });
    await expect(l.summarize("sum", sig())).rejects.toMatchObject({ code: "refused" });
  });
  it("Stop aborts a stream in progress", async () => {
    mode = "slow"; const ac = new AbortController(); const l = await llm(); const got: string[] = [];
    const p = l.stream({ system: "S", prompt: "P", tier: "default", maxTokens: 50, signal: ac.signal, onText: (d) => { got.push(d); ac.abort(); } });
    await expect(p).rejects.toBeTruthy(); expect(got.length).toBe(1);
  });
  it("an invalid key maps to a clear message", async () => {
    mode = "badkey"; const { errorCode } = await import("@/lib/llm");
    const e = await (await llm()).stream({ system: "S", prompt: "P", tier: "default", maxTokens: 50, signal: sig(), onText: () => {} }).catch((x) => x);
    expect(errorCode(e).code).toBe("server_key");
  });
});
