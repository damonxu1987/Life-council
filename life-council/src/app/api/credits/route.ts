// Remaining OpenRouter balance, shown in the sidebar so the owner notices before replies start failing.
import { guard } from "@/lib/guard";
import { openRouterCredits } from "@/lib/openrouter";

export const runtime = "nodejs";

export async function GET() {
  const g = await guard();
  if (g instanceof Response) return g;
  const c = await openRouterCredits();
  return Response.json(c ?? { remaining: null, low: false }, { headers: { "Cache-Control": "no-store" } });
}
