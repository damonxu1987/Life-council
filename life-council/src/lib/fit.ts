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
export const FIT_COUNCIL_RULE = `- Give exactly ONE bot fit "gemini" (the one that most needs local facts or quick practical answers). Give every other bot a DIFFERENT family that suits it (no two bots on the same family), so the council gets genuinely different viewpoints.`;

const RULES: [Fit, RegExp][] = [
  ["grok", /\b(devil'?s advocate|contrarian|blunt|provocat|straight talk|brutal|challenger|challenge|no[- ]nonsense|hard truth|roast|honest thing|adventur|bold|push back on fear)/i],
  ["deepseek", /\b(money|budget|financ|numbers?|data|cost|price|pay|salary|invest|cpf|tax|spreadsheet|math|quant|analy[st])/i],
  ["claude", /\b(skeptic|sceptic|critic|risk|red flag|empath|feeling|emotion|listen|therap|relationship|ethic|values|nuance|wellbeing|burnout|care\b|kind|child|kid|family|warm|guilt|patience)/i],
  ["gpt", /\b(plan|coach|step|checklist|habit|routine|strateg|career|practical|schedule|organi[sz]|system|science|script|long[- ]term|5-year|scenario)/i],
];

// Keyword fallback for a bot with no (valid) suggestion. Never returns "gemini".
export function guessFit(b: { name?: string; tagline?: string; persona?: string }): Exclude<Fit, "gemini"> {
  const text = `${b.name || ""} ${b.tagline || ""} ${b.persona || ""}`;
  for (const [f, re] of RULES) if (re.test(text)) return f as Exclude<Fit, "gemini">;
  return "gpt";
}

const LOCAL = /\b(local|logistic|visa|rules?|regulat|housing|hdb|school|admin|facts?|research|checklist|cpf|mom\b|moe\b|iras|work pass|timeline|paperwork|boundar)/i;
type Persona = { name?: string; tagline?: string; persona?: string; fit?: Fit };
const textOf = (b: Persona) => `${b.name || ""} ${b.tagline || ""} ${b.persona || ""}`;
const hits = (re: RegExp, t: string) => (t.match(new RegExp(re.source, "gi")) || []).length;

// How well each model family suits a bot: keyword hits in its profile, +3 for the AI draft's own suggestion,
// +0.5 for the keyword fallback's first choice (a tie-breaker).
function fitScores(b: Persona): Record<Fit, number> {
  const t = textOf(b);
  const sc: Record<Fit, number> = { gemini: hits(LOCAL, t), claude: 0, gpt: 0, grok: 0, deepseek: 0 };
  for (const [f, re] of RULES) sc[f] = hits(re, t);
  sc[guessFit(b)] += 0.5;
  if (b.fit && FIT_KEYS.includes(b.fit)) sc[b.fit] += 3;
  return sc;
}

// Gives each bot a model family that suits its profile, with NO two bots on the same family (company)
// while families last, and exactly one bot on Gemini in a council of 2+. `available` limits the families
// (e.g. only those OpenRouter offers). Best total match wins (exhaustive search; councils are small).
export function assignFits(bots: Persona[], available: Fit[] = FIT_KEYS): Fit[] {
  const n = bots.length; if (!n) return [];
  const fams = FIT_KEYS.filter((f) => available.includes(f) || f === "gemini");
  const sc = bots.map(fitScores);
  if (n === 1) return [fams.reduce((best, f) => (sc[0][f] > sc[0][best] ? f : best), fams.filter((f) => f !== "gemini")[0] || "gemini")];
  const others = fams.filter((f) => f !== "gemini");
  const cap = others.length ? Math.max(1, Math.ceil((n - 1) / others.length)) : n; // repeats only when bots outnumber families
  const used: Record<string, number> = {};
  let best: Fit[] = []; let bestScore = -Infinity; const cur: Fit[] = []; let steps = 0;
  const dfs = (k: number, score: number, gem: number) => {
    if (++steps > 200000) return;
    if (k === n) { if (gem === 1 && score > bestScore) { bestScore = score; best = [...cur]; } return; }
    for (const f of fams) {
      if (f === "gemini" ? gem >= 1 : (used[f] || 0) >= cap) continue;
      if (f !== "gemini" && gem === 0 && k === n - 1) continue; // the last slot must be Gemini if none yet
      used[f] = (used[f] || 0) + 1; cur.push(f);
      dfs(k + 1, score + sc[k][f] - (used[f] > 1 ? 1 : 0), gem + (f === "gemini" ? 1 : 0));
      cur.pop(); used[f]--;
    }
  };
  dfs(0, 0, 0);
  return best.length ? best : bots.map((x, i) => (i === 0 ? "gemini" : guessFit(x)));
}

// Fills every bot's fit: distinct families, exactly one Gemini (2+ bots).
export function balanceFits<T extends Persona>(bots: T[], available?: Fit[]): (Omit<T, "fit"> & { fit: Fit })[] {
  const fits = assignFits(bots, available);
  return bots.map((b, i) => ({ ...b, fit: fits[i] }));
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

// The stronger, still non-flagship model of each family (e.g. Claude Sonnet, full GPT): the dearest under maxPrice.
export function pickBest(models: PriceInfo[], maxPrice = 16): Partial<Record<Fit, string>> {
  const picks: Partial<Record<Fit, string>> = {};
  for (const f of FIT_KEYS) {
    if (!FITS[f].vendor) continue;
    const ok = models.filter((m) => m.id.startsWith(FITS[f].vendor) && !m.id.includes(":") && m.completionPerM >= 0.01 && m.completionPerM <= maxPrice && !TOO_BIG.test(m.id.split("/")[1] || ""));
    const pick = ok.sort((a, b) => b.completionPerM - a.completionPerM || (b.created || 0) - (a.created || 0))[0];
    if (pick) picks[f] = pick.id;
  }
  return picks;
}
export const pickPremium = (models: PriceInfo[], maxPrice = 16) => pickBest(models, maxPrice).claude || "";

export type Preset = "budget" | "balanced" | "quality";
export interface PresetPicks { picks?: Partial<Record<Fit, string>>; cheap?: Partial<Record<Fit, string>>; best?: Partial<Record<Fit, string>> }
export const PRESETS: { id: Preset; label: string; blurb: string }[] = [
  { id: "budget", label: "Budget", blurb: "Each bot on a different company's cheapest model. One on Gemini." },
  { id: "balanced", label: "Balanced", blurb: "Each bot on a different company that suits it, small fast models." },
  { id: "quality", label: "Quality", blurb: "Each bot on a different company's stronger model (no flagships)." },
];

// Every bot's model for a preset: families matched to each bot's profile, all different, one on Gemini.
// Returns bot id -> model id ("" = Gemini).
// Bots saved on a model that is no longer offered (a slower one, or an old one) answer with the offered model of the same
// company instead (`picks`), or with Gemini if that company has none. Mutates the bots it's given; saved bots are untouched.
export function swapUnofferedModels(bots: { model?: string | null }[], offered: Set<string>, picks: Partial<Record<Fit, string>>): void {
  for (const b of bots) if (b.model && !offered.has(b.model)) b.model = picks[fitOfModel(b.model)] || null;
}
export const fitOfModel = (model?: string | null): Fit => (model ? FIT_KEYS.find((f) => FITS[f].vendor && model.startsWith(FITS[f].vendor)) || "gpt" : "gemini");
export function presetPlan<T extends { id: string; name?: string; tagline?: string; persona?: string; model?: string | null }>(preset: Preset, bots: T[], p: PresetPicks): Record<string, string> {
  const tier = preset === "budget" ? p.cheap : preset === "quality" ? p.best : p.picks;
  const pick = (f: Fit) => tier?.[f] || p.picks?.[f] || "";
  const available = FIT_KEYS.filter((f) => f === "gemini" || pick(f));
  // Each bot's current company was chosen when it was created (by the AI reading its whole profile), so it counts
  // as a strong hint; presets then mostly change model strength, and only move a bot to remove duplicates.
  const hinted = bots.map((b) => ({ ...b, fit: fitOfModel(b.model) }));
  const fits = assignFits(hinted, available);
  return Object.fromEntries(bots.map((b, i) => [b.id, fits[i] === "gemini" ? "" : pick(fits[i])]));
}

// Rough cost of one reply in US$: ~3,000 tokens in (persona + recent chat), ~300 out. Gemini bots count as 0 here (billed by Google).
export function replyCost(m?: { promptPerM: number; completionPerM: number }) { return m ? (3000 * m.promptPerM + 300 * m.completionPerM) / 1e6 : 0; }
