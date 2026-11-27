// The AI models a bot can use: the Gemini default plus the owner's approved OpenRouter models.
import { guard } from "@/lib/guard";
import { listOpenRouterModels, openRouterEnabled } from "@/lib/openrouter";
import { pickModels, pickPremium } from "@/lib/fit";

export const runtime = "nodejs";

export async function GET() {
  const g = await guard();
  if (g instanceof Response) return g;
  const defaultName = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  if (!openRouterEnabled()) return Response.json({ enabled: false, defaultName, models: [] });
  try {
    const models = await listOpenRouterModels();
    // Suggested model per family for auto-matching new bots (cost-efficient; OPENROUTER_AUTO_MAX_PRICE in USD per 1M output tokens).
    return Response.json({ enabled: true, defaultName, models, picks: pickModels(models, Number(process.env.OPENROUTER_AUTO_MAX_PRICE) || 6), cheap: pickModels(models, 1.5), premium: pickPremium(models) });
  }
  catch { return Response.json({ enabled: true, defaultName, models: [], error: "Couldn't load the model list from OpenRouter. Try again later." }); }
}
