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

// Remaining OpenRouter balance in USD, or null if it can't be read. /credits gives the account total; a key with its own
// spending limit reports what is left of that limit on /key, which takes priority.
export async function openRouterCredits(): Promise<{ remaining: number; low: boolean } | null> {
  if (!openRouterEnabled()) return null;
  const get = async (path: string) => { const r = await fetch(`${BASE()}${path}`, { headers: { Authorization: `Bearer ${key()}` }, cache: "no-store" }); return r.ok ? ((await r.json()) as { data?: Record<string, number | null> }).data : undefined; };
  try {
    const k = await get("/key");
    let remaining = typeof k?.limit_remaining === "number" ? k.limit_remaining : null;
    if (remaining === null) { const c = await get("/credits"); if (c && typeof c.total_credits === "number") remaining = c.total_credits - (Number(c.total_usage) || 0); }
    return remaining === null ? null : { remaining, low: remaining < 1 };
  } catch { return null; }
}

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
// Only fast models are offered when picking a bot's model (set OPENROUTER_FAST_ONLY=0 to offer everything): the small,
// quick tier of each company (Gemini Flash / Flash-Lite, Claude Haiku, GPT mini, Grok fast, Mistral small, DeepSeek chat),
// never reasoning or "thinking" variants. Bots already on another model keep working: the chat route passes anyModel.
export const FAST = /(flash|haiku|mini|lite|fast|instant|small|turbo|deepseek-chat)/i;
const SLOW = /(thinking|reason|-r\d|\bo1|\bo3|\bo4|pro\b|opus|nano|preview|exp\b|code|codex|oss|vl\b|online|image)/i;
export const isFast = (id: string) => FAST.test(id.split("/")[1] || "") && !SLOW.test(id.split("/")[1] || "");

export async function listOpenRouterModels(opts: { anyModel?: boolean } = {}): Promise<ORModel[]> {
  if (!openRouterEnabled()) return [];
  const res = await fetch(`${BASE()}/models`, { next: { revalidate: 3600 } } as RequestInit);
  if (!res.ok) throw new OpenRouterError(res.status, "Couldn't load the OpenRouter model list.");
  const raw = ((await res.json()) as { data?: RawModel[] }).data || [];
  const fastOnly = !opts.anyModel && process.env.OPENROUTER_FAST_ONLY !== "0" && !process.env.OPENROUTER_MODELS;
  const all = raw.map((m) => ({ m, vendor: vendorOf(m.id) })).filter((x) => x.vendor && !SKIP.test(x.m.id) && (!fastOnly || isFast(x.m.id))).map(({ m, vendor }) => ({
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
// OpenRouter holds back the price of max_tokens up front and refuses the call (402) if the balance can't cover it, after
// which the app re-asks Gemini and the reply takes twice as long. Replies are at most ~180 words, so cap the reservation.
const OR_MAX_TOKENS = 900;
const lowEffort = (model: string) => /^(x-ai|openai|deepseek|qwen)\//.test(model);

// Reasoning models (Grok especially) can take 5+ seconds before the first word even at "low" effort. Ask for no
// reasoning first, then low effort, then nothing, stepping down only when the model rejects the setting (400 mentioning
// reasoning). The first setting a model accepts is remembered so later replies don't repeat the failed attempts.
type Reasoning = { enabled: false } | { effort: "low"; exclude: true } | undefined;
const LADDER: Reasoning[] = [{ enabled: false }, { effort: "low", exclude: true }, undefined];
const accepted = new Map<string, number>();

export async function openRouterStream(a: { model: string; system: string; prompt: string; maxTokens: number; signal: AbortSignal; onText: (d: string) => void }) {
  if (!lowEffort(a.model)) return openRouterOnce(a, undefined);
  for (let k = accepted.get(a.model) ?? 0; ; k++) {
    try { const r = await openRouterOnce(a, LADDER[k]); accepted.set(a.model, k); return r; }
    catch (e) {
      if (!(e instanceof OpenRouterError && e.status === 400 && /reason/i.test(e.message)) || k >= LADDER.length - 1) throw e;
    }
  }
}

async function openRouterOnce(a: { model: string; system: string; prompt: string; maxTokens: number; signal: AbortSignal; onText: (d: string) => void }, reasoning: Reasoning) {
  const res = await fetch(`${BASE()}/chat/completions`, {
    method: "POST", signal: a.signal,
    headers: {
      Authorization: `Bearer ${key()}`, "Content-Type": "application/json",
      "HTTP-Referer": process.env.APP_URL || "https://life-council.vercel.app", "X-Title": "Life Council",
    },
    body: JSON.stringify({ model: a.model, stream: true, max_tokens: Math.min(a.maxTokens, OR_MAX_TOKENS), ...(reasoning ? { reasoning } : {}), messages: [{ role: "system", content: a.system }, { role: "user", content: a.prompt }] }),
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
