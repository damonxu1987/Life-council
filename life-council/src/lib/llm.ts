// The only module that talks to the Anthropic API. The key stays on the server.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import type { Summary, Tier } from "./types";

export interface StreamArgs { system: string; prompt: string; tier: Tier; maxTokens: number; signal: AbortSignal; onText: (delta: string) => void }
export interface LLM {
  stream(a: StreamArgs): Promise<{ text: string; refused: boolean }>;
  pick(prompt: string, signal: AbortSignal): Promise<{ crisis: boolean; speakers: string[] }>;
  summarize(prompt: string, signal: AbortSignal): Promise<Summary>;
}

const MAIN = () => process.env.MODEL_MAIN || "claude-opus-5-5";
const FAST = () => process.env.MODEL_FAST || "claude-haiku-5-5";
// Fast bots run on the fast model; Balanced and Deep run on the main model at low / high effort.
const route = (tier: Tier) =>
  tier === "quick" ? { model: FAST(), effort: "low" as const }
  : tier === "complex" ? { model: MAIN(), effort: "high" as const }
  : { model: MAIN(), effort: "low" as const };
// Server-side refusal fallbacks exist for the Opus / Sonnet / Fable lines, not for Haiku.
const hasFallback = (model: string) => /^claude-(opus|sonnet|fable)/.test(model);

const PickSchema = z.object({ crisis: z.boolean(), speakers: z.array(z.string()) });
const SummarySchema = z.object({
  summary: z.string(), agreements: z.array(z.string()), disagreements: z.array(z.string()),
  options: z.array(z.object({ title: z.string(), pros: z.array(z.string()), cons: z.array(z.string()), bestIf: z.string() })),
  nextSteps: z.array(z.string()), disclaimer: z.string(),
});

export function anthropicLLM(): LLM {
  const client = new Anthropic();
  return {
    async stream({ system, prompt, tier, maxTokens, signal, onText }) {
      const { model, effort } = route(tier);
      const stream = client.beta.messages.stream({
        model, max_tokens: maxTokens, system,
        output_config: { effort },
        messages: [{ role: "user", content: prompt }],
        ...(hasFallback(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      }, { signal });
      let text = "";
      for await (const ev of stream) {
        if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") { text += ev.delta.text; onText(ev.delta.text); }
      }
      const final = await stream.finalMessage();
      return { text: text.trim(), refused: final.stop_reason === "refusal" };
    },
    async pick(prompt, signal) {
      const r = await client.messages.parse({
        model: FAST(), max_tokens: 1024,
        messages: [{ role: "user", content: prompt }],
        output_config: { format: zodOutputFormat(PickSchema) },
      }, { signal });
      if (r.stop_reason === "refusal" || !r.parsed_output) return { crisis: false, speakers: [] };
      return r.parsed_output;
    },
    async summarize(prompt, signal) {
      const r = await client.messages.parse({
        model: MAIN(), max_tokens: 16000,
        output_config: { effort: "high", format: zodOutputFormat(SummarySchema) },
        messages: [{ role: "user", content: prompt }],
      }, { signal });
      if (r.stop_reason === "refusal" || !r.parsed_output) throw Object.assign(new Error("No summary"), { code: "refused" });
      return r.parsed_output;
    },
  };
}

// Maps SDK errors to short codes the browser understands.
export function errorCode(e: unknown): { code: string; message: string } {
  if ((e as { name?: string })?.name === "AbortError" || e instanceof Anthropic.APIUserAbortError) return { code: "cancelled", message: "Stopped." };
  if (e instanceof Anthropic.AuthenticationError) return { code: "server_key", message: "The app's AI key is missing or invalid. Tell the app owner." };
  if (e instanceof Anthropic.RateLimitError) return { code: "busy", message: "The AI service is busy right now. Try again in a minute." };
  if (e instanceof Anthropic.BadRequestError) return { code: "bad_request", message: "The AI service rejected the request. Try clearing the chat." };
  if (e instanceof Anthropic.APIError) return { code: "upstream", message: "The AI service had a problem. Try again." };
  if ((e as { code?: string })?.code === "refused") return { code: "refused", message: "Claude declined to write this one." };
  return { code: "unknown", message: "Something went wrong. Try again." };
}
