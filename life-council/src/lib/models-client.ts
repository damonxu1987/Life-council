import type { Fit } from "./fit";
// Browser-side cache of /api/models (the Gemini default plus the owner's approved OpenRouter models).
export type ModelOption = { id: string; name: string; vendor: string; promptPerM: number; completionPerM: number };
export type ModelsInfo = { enabled: boolean; defaultName: string; models: ModelOption[]; picks?: Partial<Record<Fit, string>>; cheap?: Partial<Record<Fit, string>>; best?: Partial<Record<Fit, string>>; error?: string };
let cache: Promise<ModelsInfo> | null = null;
export const loadModels = () => (cache ??= fetch("/api/models").then((r) => r.json()).catch(() => ({ enabled: false, defaultName: "", models: [], error: "Couldn't load models." })));
export const priceLabel = (m: ModelOption) => (m.completionPerM < 0.01 ? "free" : "$" + m.completionPerM.toFixed(m.completionPerM < 1 ? 2 : 0) + "/M out");
export const byVendor = (ms: ModelOption[]) => Object.entries(ms.reduce<Record<string, ModelOption[]>>((g, m) => { (g[m.vendor] ||= []).push(m); return g; }, {}));
