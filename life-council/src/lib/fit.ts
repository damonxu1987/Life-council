// Matches each bot to the AI model family that suits how it behaves. Pure: used by the server and the browser.
// The AI draft suggests a "fit" per bot; guessFit() is the keyword fallback; balanceFits() keeps exactly one bot on Gemini.
// pickModels() turns each family into one cost-efficient OpenRouter model (never a top-tier, token-hungry one).

export type Fit = "gemini" | "claude" | "gpt" | "grok" | "deepseek";
export const FIT_KEYS: Fit[] = ["gemini", "claude", "gpt", "grok", "deepseek"];

export const FITS: Record<Fit, { label: string; vendor: string; why: string }> = {
  gemini: { label: "Gemini", vendor: "", why: "fast and up to date on local facts; uses the app's Gemini key" },
  claude: { label: "Claude", vendor: "anthropic/", why: "careful, nuanced reasoning: good for critics, feelings and hard trade-offs" },
  gpt: { label: "GPT", vendor: "openai/", why: "structured and practical: plans, checklists and step-by-step advice" },
  grok: { label: "Grok", vendor: "x-ai/", why: "blunt and contrarian: says the uncomfortable thing" },
  deepseek: { label: "DeepSeek", vendor: "deepseek/", why: "analytical and numbers-heavy, at very low cost" },
};

// Text for the AI drafting prompts.
export const FIT_GUIDE = `- fit: which AI model family suits this bot's behaviour best. Choose from:
  "claude" (careful, nuanced reasoning: skeptics, critics, empathetic listeners, ethics, hard trade-offs),
  "gpt" (structured and practical: planners, coaches, checklists, step-by-step how-to),
  "grok" (blunt, contrarian, provocative: devil's advocates, straight talkers, challengers),
  "deepseek" (analytical and quantitative: money, budgets, data, numbers, cost comparisons),
  "gemini" (fast, current facts and local knowledge: logistics, rules, local specifics, quick practical answers).`;
export const FIT_COUNCIL_RULE = `- Give exactly ONE bot fit "gemini" (the one that most needs local facts or quick practical answers). Spread the other bots across different families where it suits them, so the council gets genuinely different viewpoints.`;

const RULES: [Fit, RegExp][] = [
  ["grok", /\b(devil'?s advocate|contrarian|blunt|provocat|straight talk|brutal|challenger|challenge|no[- ]nonsense|hard truth|roast)/i],
  ["deepseek", /\b(money|budget|financ|numbers?|data|cost|price|pay|salary|invest|cpf|tax|spreadsheet|math|quant|analy[st])/i],
  ["claude", /\b(skeptic|sceptic|critic|risk|red flag|empath|feeling|emotion|listen|therap|relationship|ethic|values|nuance|wellbeing|burnout|care\b)/i],
  ["gpt", /\b(plan|coach|step|checklist|habit|routine|strateg|career|logistic|practical|schedule|organi[sz])/i],
];

// Keyword fallback for a bot with no (valid) suggestion. Never returns "gemini".
export function guessFit(b: { name?: string; tagline?: string; persona?: string }): Exclude<Fit, "gemini"> {
  const text = `${b.name || ""} ${b.tagline || ""} ${b.persona || ""}`;
  for (const [f, re] of RULES) if (re.test(text)) return f as Exclude<Fit, "gemini">;
  return "gpt";
}

const LOCAL = /\b(local|logistic|visa|rules?|regulat|housing|hdb|school|admin|practical|facts?|research|checklist)/i;

// Fills gaps and keeps exactly one Gemini bot in a council of 2 or more.
export function balanceFits<T extends { name?: string; tagline?: string; persona?: string; fit?: Fit }>(bots: T[]): (Omit<T, "fit"> & { fit: Fit })[] {
  let out: (Omit<T, "fit"> & { fit: Fit })[] = bots.map((b) => ({ ...b, fit: (b.fit && FIT_KEYS.includes(b.fit) ? b.fit : guessFit(b)) as Fit }));
  if (out.length < 2) return out;
  const gem = out.map((b, i) => (b.fit === "gemini" ? i : -1)).filter((i) => i >= 0);
  if (gem.length > 1) out = out.map((b, i) => (i !== gem[0] && b.fit === "gemini" ? { ...b, fit: guessFit(b) } : b));
  if (gem.length === 0) {
    const text = (b: { name?: string; tagline?: string; persona?: string }) => `${b.name || ""} ${b.tagline || ""} ${b.persona || ""}`;
    let i = out.findIndex((b) => LOCAL.test(text(b)));
    if (i < 0) { // otherwise the bot whose family is most repeated, so variety goes up
      const n: Record<string, number> = {}; out.forEach((b) => (n[b.fit] = (n[b.fit] || 0) + 1));
      i = out.reduce((best, b, j) => (n[b.fit] > n[out[best].fit] ? j : best), out.length - 1);
    }
    out[i] = { ...out[i], fit: "gemini" };
  }
  return out;
}

export interface PriceInfo { id: string; vendor?: string; completionPerM: number; created?: number }
// Big flagship or slow reasoning variants drain tokens; tiny ones argue poorly.
// Coding, open-weight test and other special-purpose variants are skipped too.
const TOO_BIG = /(opus|fable|ultra|heavy|-pro\b|-pro-|\bpro\b|reasoner|thinking|-r\d|research|\bo1|\bo3|\bo4|nano|preview|exp\b|code|codex|oss|instruct|prover|latest|vl\b|online)/i;

// One cost-efficient model per family: the newest one under maxPrice per 1M output tokens (default $6),
// else the cheapest paid one. Free models are skipped (rate-limited and unreliable).
export function pickModels(models: PriceInfo[], maxPrice = 6): Partial<Record<Fit, string>> {
  const picks: Partial<Record<Fit, string>> = {};
  for (const f of FIT_KEYS) {
    if (!FITS[f].vendor) continue;
    // Plain ids only: ":batch", ":free", ":thinking", ":online" and other variants are special-purpose.
    const mine = models.filter((m) => m.id.startsWith(FITS[f].vendor) && !m.id.includes(":") && m.completionPerM >= 0.01);
    const sane = mine.filter((m) => !TOO_BIG.test(m.id.split("/")[1] || ""));
    const pool = sane.length ? sane : mine;
    const under = pool.filter((m) => m.completionPerM <= maxPrice).sort((a, b) => (b.created || 0) - (a.created || 0) || a.completionPerM - b.completionPerM);
    const pick = under[0] || [...pool].sort((a, b) => a.completionPerM - b.completionPerM)[0];
    if (pick) picks[f] = pick.id;
  }
  return picks;
}

export const modelForFit = (fit: Fit | undefined, picks: Partial<Record<Fit, string>> | undefined) => (fit && picks?.[fit]) || "";

// The best mid-tier Claude (e.g. Sonnet) for the one bot the "Quality" preset upgrades: the dearest non-flagship under maxPrice.
export function pickPremium(models: PriceInfo[], maxPrice = 16): string {
  const ok = models.filter((m) => m.id.startsWith("anthropic/") && !m.id.includes(":") && m.completionPerM >= 0.01 && m.completionPerM <= maxPrice && !TOO_BIG.test(m.id.split("/")[1] || ""));
  return ok.sort((a, b) => b.completionPerM - a.completionPerM || (b.created || 0) - (a.created || 0))[0]?.id || "";
}

export type Preset = "budget" | "balanced" | "quality";
export interface PresetPicks { picks?: Partial<Record<Fit, string>>; cheap?: Partial<Record<Fit, string>>; premium?: string }
export const PRESETS: { id: Preset; label: string; blurb: string }[] = [
  { id: "budget", label: "Budget", blurb: "Gemini + DeepSeek + Grok fast. Cheapest, still varied." },
  { id: "balanced", label: "Balanced", blurb: "Each bot on the family that suits it, all small models." },
  { id: "quality", label: "Quality", blurb: "Balanced, plus your key critic or listener on a stronger Claude." },
];
const KEY_BOT = /(skeptic|sceptic|critic|devil|empath|listen|feeling|coach|care\b|risk)/i;

// Works out every bot's model for a preset. Returns bot id -> model id ("" = Gemini).
export function presetPlan<T extends { id: string; name?: string; tagline?: string; persona?: string }>(preset: Preset, bots: T[], p: PresetPicks): Record<string, string> {
  const fits = balanceFits(bots);
  const out: Record<string, string> = {};
  if (preset === "budget") {
    let alt = 0;
    fits.forEach((b) => {
      if (b.fit === "gemini") { out[b.id] = ""; return; }
      const fam: Fit = b.fit === "grok" || b.fit === "deepseek" ? b.fit : alt++ % 2 === 0 ? "deepseek" : "grok";
      out[b.id] = p.cheap?.[fam] || p.picks?.[fam] || "";
    });
    return out;
  }
  fits.forEach((b) => { out[b.id] = b.fit === "gemini" ? "" : p.picks?.[b.fit] || ""; });
  if (preset === "quality" && p.premium) {
    const text = (b: { name?: string; tagline?: string; persona?: string }) => `${b.name || ""} ${b.tagline || ""} ${b.persona || ""}`;
    const key = fits.find((b) => b.fit === "claude" && KEY_BOT.test(text(b))) || fits.find((b) => b.fit === "claude") || fits.find((b) => b.fit !== "gemini" && KEY_BOT.test(text(b))) || fits.find((b) => b.fit !== "gemini");
    if (key) out[key.id] = p.premium;
  }
  return out;
}

// Rough cost of one reply in US$: ~3,000 tokens in (persona + recent chat), ~300 out. Gemini bots count as 0 here (billed by Google).
export function replyCost(m?: { promptPerM: number; completionPerM: number }) { return m ? (3000 * m.promptPerM + 300 * m.completionPerM) / 1e6 : 0; }
