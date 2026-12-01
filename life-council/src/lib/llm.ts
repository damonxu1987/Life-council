// The only module the app calls for AI. Gemini by default; a bot with an OpenRouter model goes through openrouter.ts. Keys stay on the server.
import { ApiError, GoogleGenAI, ThinkingLevel, type GenerateContentConfig } from "@google/genai";
import { z } from "zod/v4";
import type { CouncilDraft, Summary, Tier } from "./types";
import { OpenRouterError, openRouterStream } from "./openrouter";
import { FIT_KEYS, type Fit } from "./fit";

export interface StreamArgs { system: string; prompt: string; tier: Tier; maxTokens: number; signal: AbortSignal; onText: (delta: string) => void; model?: string }
export interface LLM {
  stream(a: StreamArgs): Promise<{ text: string; refused: boolean }>;
  pick(prompt: string, signal: AbortSignal): Promise<{ crisis: boolean; speakers: string[] }>;
  summarize(prompt: string, signal: AbortSignal): Promise<Summary>;
  draftCouncil(prompt: string, signal: AbortSignal): Promise<CouncilDraft>;
  writePersona(prompt: string, signal: AbortSignal): Promise<{ tagline: string; persona: string }>;
  facts?(prompt: string, signal: AbortSignal): Promise<string[]>;
  draftBot(prompt: string, signal: AbortSignal): Promise<{ name: string; tagline: string; persona: string; style: "brief" | "balanced" | "detailed"; avatar?: string; fit?: Fit }>;
}

// GEMINI_MODEL answers Balanced and Deep bots and writes summaries.
// GEMINI_MODEL_FAST answers Fast bots and runs the quick safety/speaker check.
const MAIN = () => process.env.GEMINI_MODEL || "gemini-3.8-flash";
const FAST = () => process.env.GEMINI_MODEL_FAST || MAIN();
// Fast only: every bot reply uses the fast model at low thinking, whatever tier the bot was saved with (old bots
// may still say Balanced or Deep). Set GEMINI_ALLOW_SLOW=1 to bring the three tiers back.
const route = (tier: Tier) =>
  process.env.GEMINI_ALLOW_SLOW !== "1" ? { model: FAST(), level: ThinkingLevel.LOW }
  : tier === "quick" ? { model: FAST(), level: ThinkingLevel.LOW }
  : tier === "complex" ? { model: MAIN(), level: ThinkingLevel.HIGH }
  : { model: MAIN(), level: ThinkingLevel.LOW }; // LOW: live timings with MINIMAL were slow (suspected rejection then fallback to default thinking); the fallback now logs a warning

// A model that hasn't produced its first word after FIRST_WORD_TIMEOUT_MS (default 12s) is stopped. Gemini is asked once
// more (a stalled request usually succeeds on a second try); an OpenRouter model falls back to Gemini. Without this, one
// stalled request made a reply take 40+ seconds.
const FIRST_WORD_MS = () => Number(process.env.FIRST_WORD_TIMEOUT_MS) || 12000;
function deadline(parent: AbortSignal, ms: number) {
  const c = new AbortController(); const on = () => c.abort(); parent.addEventListener("abort", on);
  let timedOut = false; const t = setTimeout(() => { timedOut = true; c.abort(); }, ms);
  return { signal: c.signal, get timedOut() { return timedOut; }, seen: () => clearTimeout(t), clear: () => { clearTimeout(t); parent.removeEventListener("abort", on); } };
}

const BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);

const PickSchema = z.object({ crisis: z.boolean(), speakers: z.array(z.string()) });
const SummarySchema = z.object({
  summary: z.string(), agreements: z.array(z.string()), disagreements: z.array(z.string()),
  options: z.array(z.object({ title: z.string(), pros: z.array(z.string()), cons: z.array(z.string()), bestIf: z.string() })),
  nextSteps: z.array(z.string()), disclaimer: z.string(),
});

const DraftSchema = z.object({
  name: z.string(), purpose: z.string(),
  bots: z.array(z.object({ name: z.string(), tagline: z.string(), persona: z.string(), style: z.enum(["brief", "balanced", "detailed"]), avatar: z.string().optional(), fit: z.enum(FIT_KEYS as [Fit, ...Fit[]]).optional() })).min(1).max(6),
});
const FactsSchema = z.object({ facts: z.array(z.string()) });
const PersonaSchema = z.object({ tagline: z.string(), persona: z.string() });
const BotSchema = z.object({ name: z.string(), tagline: z.string(), persona: z.string(), style: z.enum(["brief", "balanced", "detailed"]), avatar: z.string().optional(), fit: z.enum(FIT_KEYS as [Fit, ...Fit[]]).optional() });

// Some models don't accept every thinking level. If the request is rejected for that, retry once without it.
async function withThinkingFallback<T>(cfg: GenerateContentConfig, run: (c: GenerateContentConfig) => Promise<T>): Promise<T> {
  try { return await run(cfg); }
  catch (e) {
    if (e instanceof ApiError && e.status === 400 && cfg.thinkingConfig && /thinking/i.test(e.message)) {
      console.warn(`[timing] thinking level ${cfg.thinkingConfig.thinkingLevel} rejected by the model; retrying without it (slower): ${e.message.slice(0, 120)}`);
      const { thinkingConfig: _drop, ...rest } = cfg; return run(rest);
    }
    throw e;
  }
}

export function geminiLLM(): LLM {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, ...(process.env.GEMINI_BASE_URL ? { httpOptions: { baseUrl: process.env.GEMINI_BASE_URL } } : {}) });

  async function json<T>(model: string, level: ThinkingLevel, prompt: string, schema: z.ZodType<T>, maxTokens: number, signal: AbortSignal): Promise<T | null> {
    const cfg: GenerateContentConfig = {
      abortSignal: signal, maxOutputTokens: maxTokens, thinkingConfig: { thinkingLevel: level },
      responseMimeType: "application/json", responseJsonSchema: z.toJSONSchema(schema),
    };
    const r = await withThinkingFallback(cfg, (c) => ai.models.generateContent({ model, contents: prompt, config: c }));
    if (r.promptFeedback?.blockReason || BLOCKED.has(String(r.candidates?.[0]?.finishReason))) return null;
    try { const p = schema.safeParse(JSON.parse(r.text || "")); return p.success ? p.data : null; } catch { return null; }
  }

  return {
    async stream({ system, prompt, tier, maxTokens, signal, onText, model: chosen }) {
      if (chosen) {
        let wrote = false; const g = deadline(signal, FIRST_WORD_MS());
        try { return await openRouterStream({ model: chosen, system, prompt, maxTokens, signal: g.signal, onText: (d) => { wrote = true; g.seen(); onText(d); } }); }
        catch (e) {
          if (g.timedOut && !wrote && !signal.aborted) console.warn(`[openrouter] ${chosen} gave no first word in ${FIRST_WORD_MS()}ms; answering with Gemini instead`);
          // If the chosen model is unavailable (bad id, no credits, outage, too slow), answer with Gemini instead of failing the turn.
          else if (!(e instanceof OpenRouterError) || wrote || signal.aborted) throw e;
          else console.warn(`[openrouter] ${chosen} failed (${e.status}: ${e.message.slice(0, 160)}); answering with Gemini instead`);
        } finally { g.clear(); }
      }
      const { model, level } = route(tier);
      for (let attempt = 0; ; attempt++) {
        const g = deadline(signal, FIRST_WORD_MS());
        const cfg: GenerateContentConfig = { abortSignal: g.signal, systemInstruction: system, maxOutputTokens: maxTokens, thinkingConfig: { thinkingLevel: level } };
        let text = ""; let refused = false;
        try {
          const stream = await withThinkingFallback(cfg, (c) => ai.models.generateContentStream({ model, contents: prompt, config: c }));
          for await (const chunk of stream) {
            g.seen();
            if (chunk.promptFeedback?.blockReason || BLOCKED.has(String(chunk.candidates?.[0]?.finishReason))) refused = true;
            const t = chunk.text;
            if (t) { text += t; onText(t); }
          }
          return { text: text.trim(), refused: refused && !text.trim() };
        } catch (e) {
          if (!g.timedOut || signal.aborted || text) throw e;
          console.warn(`[timing] ${model} gave no first word in ${FIRST_WORD_MS()}ms${attempt === 0 ? "; trying once more" : "; giving up"}`);
          if (attempt > 0) throw Object.assign(new Error("The AI took too long to start."), { code: "timeout" });
        } finally { g.clear(); }
      }
    },
    async pick(prompt, signal) {
      return (await json(FAST(), ThinkingLevel.LOW, prompt, PickSchema, 300, signal)) ?? { crisis: false, speakers: [] };
    },
    async summarize(prompt, signal) {
      const s = await json(MAIN(), ThinkingLevel.HIGH, prompt, SummarySchema, 16000, signal);
      if (!s) throw Object.assign(new Error("No summary"), { code: "refused" });
      return s;
    },
    async draftCouncil(prompt, signal) {
      const d = await json(MAIN(), ThinkingLevel.MEDIUM, prompt, DraftSchema, 8000, signal);
      if (!d) throw Object.assign(new Error("No draft"), { code: "refused" });
      return d;
    },
    async draftBot(prompt, signal) {
      const b = await json(MAIN(), ThinkingLevel.LOW, prompt, BotSchema, 2000, signal);
      if (!b) throw Object.assign(new Error("No bot"), { code: "refused" });
      return b;
    },
    async facts(prompt, signal) {
      const f = await json(MAIN(), ThinkingLevel.LOW, prompt, FactsSchema, 6000, signal);
      if (!f) throw Object.assign(new Error("No facts"), { code: "refused" });
      return f.facts.map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, 40);
    },
    async writePersona(prompt, signal) {
      const p = await json(MAIN(), ThinkingLevel.LOW, prompt, PersonaSchema, 2000, signal);
      if (!p) throw Object.assign(new Error("No persona"), { code: "refused" });
      return p;
    },
  };
}

// Reads a PDF or image the user attached and returns its text (or a faithful description) for the bots.
export async function extractDocument(base64: string, mimeType: string, name: string, signal: AbortSignal): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, ...(process.env.GEMINI_BASE_URL ? { httpOptions: { baseUrl: process.env.GEMINI_BASE_URL } } : {}) });
  const r = await ai.models.generateContent({
    model: MAIN(),
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64 } }, { text: `This is a document the user named "${name}". Transcribe all of its text faithfully, keeping numbers, dates, amounts and headings. If it is a photo or screenshot without much text, describe what it shows in detail. Output plain text only, no commentary.` }] }],
    config: { abortSignal: signal, maxOutputTokens: 16000, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
  });
  if (r.promptFeedback?.blockReason) throw Object.assign(new Error("blocked"), { code: "refused" });
  return (r.text || "").trim();
}

// Maps SDK errors to short codes the browser understands.
export function errorCode(e: unknown): { code: string; message: string } {
  const name = (e as { name?: string })?.name;
  if (name === "AbortError" || (e as { code?: string })?.code === "cancelled") return { code: "cancelled", message: "Stopped." };
  if ((e as { code?: string })?.code === "timeout") return { code: "timeout", message: "The AI took too long to start. Try again." };
  if ((e as { code?: string })?.code === "refused") return { code: "refused", message: "The AI declined to write this one." };
  if (e instanceof OpenRouterError) {
    if (e.status === 401 || e.status === 403) return { code: "server_key", message: "The app's OpenRouter key is missing or invalid. Tell the app owner." };
    if (e.status === 402) return { code: "credits", message: "The app's OpenRouter credits have run out. Tell the app owner, or switch this bot back to the default model." };
    if (e.status === 429) return { code: "busy", message: "That AI model is busy right now. Try again in a minute, or pick another model for this bot." };
    if (e.status === 404 || (e.status === 400 && /model/i.test(e.message))) return { code: "model", message: "This bot's AI model isn't available any more. Edit the bot and pick another model." };
    return { code: "upstream", message: "The AI service had a problem. Try again." };
  }
  if (e instanceof ApiError) {
    if (e.status === 401 || e.status === 403 || /api key/i.test(e.message)) return { code: "server_key", message: "The app's AI key is missing or invalid. Tell the app owner." };
    if (e.status === 429) return { code: "busy", message: "The AI service is busy or out of quota right now. Try again in a minute." };
    if (e.status === 404) return { code: "model", message: "The AI model setting is wrong. Tell the app owner (GEMINI_MODEL)." };
    if (e.status === 400) return { code: "bad_request", message: "The AI service rejected the request. Try clearing the chat." };
    return { code: "upstream", message: "The AI service had a problem. Try again." };
  }
  return { code: "unknown", message: "Something went wrong. Try again." };
}
