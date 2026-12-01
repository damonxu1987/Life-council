import { supabaseServer } from "@/lib/supabase/server";
import { geminiLLM, errorCode } from "@/lib/llm";
import { runTurn } from "@/lib/council";
import { listOpenRouterModels, openRouterEnabled } from "@/lib/openrouter";
import { pickModels, swapUnofferedModels } from "@/lib/fit";
import { isAllowed, dailyLimit } from "@/lib/access";
import type { Bot, ChatEvent, Council, Msg } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const bad = (code: string, message: string, status: number) => Response.json({ code, message }, { status });

export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return bad("signed_out", "Please sign in again.", 401);
  if (!isAllowed(user.email)) return bad("not_invited", "This account isn't invited to use the app.", 403);
  if (!process.env.GEMINI_API_KEY) return bad("server_key", "The app's AI key isn't set up yet. Tell the app owner.", 500);

  const body = await req.json().catch(() => null) as { councilId?: string; action?: string; text?: string; who?: string } | null;
  const action = (["more", "summarize", "review", "ask", "debate"] as const).find((a) => a === body?.action) ?? "send";
  if (!body?.councilId) return bad("bad_request", "Missing council.", 400);

  // Row-level security limits every query below to this user's own rows. Independent reads run in parallel.
  const t0 = Date.now();
  const since = new Date(Date.now() - 864e5).toISOString();
  const [{ data: council }, { data: recent }, { count }, { data: prof }, { data: docs }, { data: past }, { data: mems }] = await Promise.all([
    supabase.from("councils").select("*").eq("id", body.councilId).maybeSingle<Council>(),
    supabase.from("messages").select("*").eq("council_id", body.councilId).order("id", { ascending: false }).limit(60),
    supabase.from("usage").select("id", { count: "exact", head: true }).gte("created_at", since),
    supabase.from("profiles").select("about, region").maybeSingle<{ about: string; region: string }>(),
    supabase.from("council_docs").select("name, content").eq("council_id", body.councilId).order("created_at"),
    supabase.from("decisions").select("decision, reason, outcome, rating").order("created_at", { ascending: false }).limit(5),
    supabase.from("memories").select("content").or(`council_id.is.null,council_id.eq.${body.councilId}`).order("created_at").limit(60),
  ]);
  if (!council) return bad("not_found", "That council doesn't exist any more.", 404);
  const { data: botRows } = council.member_ids.length ? await supabase.from("bots").select("*").in("id", council.member_ids) : { data: [] as Bot[] };
  const bots = Object.fromEntries((botRows as Bot[] || []).map((b) => [b.id, b]));
  // Only offered models (the owner's list, fast ones only by default) may be used, whatever a bot row says. A bot saved
  // on any other model answers with the offered model of the same company, or Gemini if there is none.
  let allowed = new Set<string>();
  if (openRouterEnabled() && (botRows as Bot[] || []).some((b) => b.model)) {
    const offered = await listOpenRouterModels().catch(() => []);
    allowed = new Set(offered.map((m) => m.id));
    swapUnofferedModels(Object.values(bots), allowed, pickModels(offered, Number(process.env.OPENROUTER_AUTO_MAX_PRICE) || 6));
  }
  const history = ((recent as Msg[]) || []).reverse();
  let used = count ?? 0;
  const loadMs = Date.now() - t0;
  const limit = dailyLimit();

  const ctl = new AbortController();
  req.signal.addEventListener("abort", () => ctl.abort());
  const enc = new TextEncoder();
  const writes: PromiseLike<void>[] = [];

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: ChatEvent) => { try { controller.enqueue(enc.encode(JSON.stringify(e) + "\n")); } catch { /* client went away */ } };
      emit({ t: "timing", load: loadMs });
      try {
        await runTurn({
          action, about: prof?.about, region: prof?.region, docs: (docs as { name: string; content: string }[]) || [], past: (past as { decision: string; reason: string; outcome: string; rating: number | null }[]) || [], memories: ((mems as { content: string }[]) || []).map((m) => m.content), allowModel: (id) => allowed.has(id), log: (line) => console.log(`[timing] action=${action} load_ms=${loadMs} ${line}`), text: body.text, who: body.who, council, bots, history, llm: geminiLLM(), signal: ctl.signal, emit,
          save: async (m) => {
            const { data, error } = await supabase.from("messages").insert({ ...m, council_id: council.id }).select().single<Msg>();
            if (error || !data) throw new Error("save failed: " + error?.message);
            return data;
          },
          // The usage row is written in the background (awaited before the stream closes) so it never delays a reply.
          spend: async (kind, check) => {
            if (used >= limit) throw Object.assign(new Error("limit"), { code: "limit" });
            if (check) return;
            used++; writes.push(supabase.from("usage").insert({ kind }).then(({ error }) => { if (error) console.error("usage insert failed", error.message); }));
          },
        });
      } catch (e) {
        const code = (e as { code?: string })?.code;
        if (code === "limit") emit({ t: "error", code: "limit", message: `You've used today's ${limit} replies. Try again tomorrow.` });
        else { const er = errorCode(e); if (er.code !== "cancelled") console.error("chat error", e); emit({ t: "error", ...er }); }
      } finally {
        await Promise.allSettled(writes);
        await supabase.from("councils").update({ last_message_at: new Date().toISOString() }).eq("id", council.id);
        controller.close();
      }
    },
    cancel() { ctl.abort(); },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
