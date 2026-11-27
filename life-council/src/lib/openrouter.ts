// OpenRouter access (one key for Claude, GPT, Gemini, Grok, DeepSeek, Llama and more). Server only.
// Docs: https://openrouter.ai/docs (OpenAI-compatible chat completions with SSE streaming).

import { pickBest, pickModels } from "./fit";

export class OpenRouterError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "OpenRouterError"; }
}

const BASE = () => process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";
// OPENROUTER_API_KEY is the documented name; the other spellings are accepted so a renamed variable still works.
const key = () => process.env.OPENROUTER_API_KEY || process.env.Openrouterapi || process.env.OPENROUTER_API || process.env.OPENROUTER_KEY || "";
export const openRouterEnabled = () => !!key();

export interface ORModel { id: string; name: string; vendor: string; promptPerM: number; completionPerM: number; created: number }

// Friendly vendor names, also used to label bots in the UI.
export const VENDORS: Record<string, string> = {
  "google/": "Google Gemini", "anthropic/": "Anthropic Claude", "openai/": "OpenAI GPT", "x-ai/": "xAI Grok",
  "deepseek/": "DeepSeek", "meta-llama/": "Meta Llama", "mistralai/": "Mistral", "qwen/": "Qwen",
};
const vendorOf = (id: string) => Object.entries(VENDORS).find(([p]) => id.startsWith(p))?.[1];
// ":batch" variants only work with the batch API, not live chat, so they are never offered.
const SKIP = /(embed|image|audio|tts|whisper|dall-e|moderation|guard|vision-preview|search|:batch)/i;

type RawModel = { id: string; name?: string; created?: number; pricing?: { prompt?: string; completion?: string } };

// The models friends may pick. The owner controls this with OPENROUTER_MODELS (exact ids, comma-separated)
// or, if unset, OPENROUTER_MAX_PRICE (USD per 1M output tokens, default 20) with the newest few per vendor.
export async function listOpenRouterModels(): Promise<ORModel[]> {
  if (!openRouterEnabled()) return [];
  const res = await fetch(`${BASE()}/models`, { next: { revalidate: 3600 } } as RequestInit);
  if (!res.ok) throw new OpenRouterError(res.status, "Couldn't load the OpenRouter model list.");
  const raw = ((await res.json()) as { data?: RawModel[] }).data || [];
  const all = raw.map((m) => ({ m, vendor: vendorOf(m.id) })).filter((x) => x.vendor && !SKIP.test(x.m.id)).map(({ m, vendor }) => ({
    id: m.id, name: (m.name || m.id).replace(/^[^:]+:\s*/, ""), vendor: vendor!, created: m.created || 0,
    promptPerM: Number(m.pricing?.prompt || 0) * 1e6, completionPerM: Number(m.pricing?.completion || 0) * 1e6,
  }));
  const allow = (process.env.OPENROUTER_MODELS || "").split(",").map((s) => s.trim()).filter(Boolean);
  let picked = allow.length ? all.filter((m) => allow.includes(m.id))
    : all.filter((m) => m.completionPerM <= (Number(process.env.OPENROUTER_MAX_PRICE) || 20) && m.completionPerM >= 0);
  if (!allow.length) {
    const per: Record<string, number> = {};
    picked = picked.sort((a, b) => b.created - a.created).filter((m) => (per[m.vendor] = (per[m.vendor] || 0) + 1) <= 5);
    // Always offer the cost-efficient model each bot family is auto-matched to.
    const auto = [...Object.values(pickModels(all, Number(process.env.OPENROUTER_AUTO_MAX_PRICE) || 6)), ...Object.values(pickModels(all, 1.5)), ...Object.values(pickBest(all))];
    picked = [...picked, ...all.filter((m) => auto.includes(m.id) && !picked.some((p) => p.id === m.id))];
  }
  return picked.sort((a, b) => a.vendor.localeCompare(b.vendor) || a.name.localeCompare(b.name))
    .map(({ id, name, vendor, promptPerM, completionPerM, created }) => ({ id, name, vendor, promptPerM, completionPerM, created }));
}

// Reasoning models (Grok, GPT, DeepSeek) can think for many seconds before the first word. Advice replies don't need
// that, so ask for low effort. Claude and Gemini don't think unless asked, so they get nothing (asking would switch it on).
const lowEffort = (model: string) => /^(x-ai|openai|deepseek|qwen)\//.test(model);

export async function openRouterStream(a: { model: string; system: string; prompt: string; maxTokens: number; signal: AbortSignal; onText: (d: string) => void }) {
  try { return await openRouterOnce(a, lowEffort(a.model)); }
  catch (e) {
    // A model that rejects the reasoning setting: retry once without it.
    if (e instanceof OpenRouterError && e.status === 400 && lowEffort(a.model) && /reason/i.test(e.message)) return openRouterOnce(a, false);
    throw e;
  }
}

async function openRouterOnce(a: { model: string; system: string; prompt: string; maxTokens: number; signal: AbortSignal; onText: (d: string) => void }, low: boolean) {
  const res = await fetch(`${BASE()}/chat/completions`, {
    method: "POST", signal: a.signal,
    headers: {
      Authorization: `Bearer ${key()}`, "Content-Type": "application/json",
      "HTTP-Referer": process.env.APP_URL || "https://life-council.vercel.app", "X-Title": "Life Council",
    },
    body: JSON.stringify({ model: a.model, stream: true, max_tokens: a.maxTokens, ...(low ? { reasoning: { effort: "low", exclude: true } } : {}), messages: [{ role: "system", content: a.system }, { role: "user", content: a.prompt }] }),
  });
  if (!res.ok || !res.body) {
    let msg = `OpenRouter error ${res.status}`;
    try { const j = (await res.json()) as { error?: { message?: string } }; if (j.error?.message) msg = j.error.message; } catch { /* not JSON */ }
    throw new OpenRouterError(res.status, msg);
  }
  const reader = res.body.getReader(); const dec = new TextDecoder();
  let buf = "", text = "", refused = false;
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue; // ": OPENROUTER PROCESSING" keep-alives and blank lines
      const data = line.slice(5).trim(); if (data === "[DONE]") return { text: text.trim(), refused: refused && !text.trim() };
      let j: { error?: { code?: number; message?: string }; choices?: { delta?: { content?: string }; finish_reason?: string }[] };
      try { j = JSON.parse(data); } catch { continue; }
      if (j.error) throw new OpenRouterError(Number(j.error.code) || 502, j.error.message || "OpenRouter stream error");
      const d = j.choices?.[0]?.delta?.content;
      if (d) { text += d; a.onText(d); }
      if (j.choices?.[0]?.finish_reason === "content_filter") refused = true;
    }
  }
  return { text: text.trim(), refused: refused && !text.trim() };
}
