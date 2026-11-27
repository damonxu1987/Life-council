// The AI models a bot can use: the Gemini default plus the owner's approved OpenRouter models.
import { guard } from "@/lib/guard";
import { listOpenRouterModels, openRouterEnabled } from "@/lib/openrouter";

export const runtime = "nodejs";

export async function GET() {
  const g = await guard();
  if (g instanceof Response) return g;
  const defaultName = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  if (!openRouterEnabled()) return Response.json({ enabled: false, defaultName, models: [] });
  try { return Response.json({ enabled: true, defaultName, models: await listOpenRouterModels() }); }
  catch { return Response.json({ enabled: true, defaultName, models: [], error: "Couldn't load the model list from OpenRouter. Try again later." }); }
}
