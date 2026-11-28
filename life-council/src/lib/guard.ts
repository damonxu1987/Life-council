// Shared checks for API routes: signed in, invited, AI key present, and within today's limit.
import { supabaseServer } from "@/lib/supabase/server";
import { isAllowed, dailyLimit } from "@/lib/access";

export type Guarded = { supabase: Awaited<ReturnType<typeof supabaseServer>>; used: number; limit: number };

export async function guard(): Promise<Guarded | Response> {
  const bad = (code: string, message: string, status: number) => Response.json({ code, message }, { status });
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return bad("signed_out", "Please sign in again.", 401);
  if (!isAllowed(user.email)) return bad("not_invited", "This account isn't invited to use the app.", 403);
  if (!process.env.GEMINI_API_KEY) return bad("server_key", "The app's AI key isn't set up yet. Tell the app owner.", 500);
  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await supabase.from("usage").select("id", { count: "exact", head: true }).gte("created_at", since);
  return { supabase, used: count ?? 0, limit: dailyLimit() };
}
