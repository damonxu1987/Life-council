// AI helpers for building councils: draft a whole council from a description, or write one bot's personality.
import { guard } from "@/lib/guard";
import { geminiLLM, errorCode } from "@/lib/llm";
import { botFromDescriptionPrompt, cleanDraft, councilDraftPrompt, memoryImportPrompt, personaPrompt } from "@/lib/council";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const g = await guard();
  if (g instanceof Response) return g;
  if (g.used >= g.limit) return Response.json({ code: "limit", message: `You've used today's ${g.limit} replies. Try again tomorrow.` }, { status: 429 });

  const body = await req.json().catch(() => null) as { action?: string; description?: string; name?: string; notes?: string; purpose?: string; text?: string } | null;
  const llm = geminiLLM();
  try {
    if (body?.action === "council") {
      const description = String(body.description || "").trim().slice(0, 2000);
      if (description.length < 8) return Response.json({ code: "bad_request", message: "Describe what you want to talk through in a sentence or two." }, { status: 400 });
      await g.supabase.from("usage").insert({ kind: "assist" });
      const { data: prof } = await g.supabase.from("profiles").select("about, region").maybeSingle<{ about: string; region: string }>();
      const draft = cleanDraft(await llm.draftCouncil(councilDraftPrompt(description, prof?.about, prof?.region), req.signal));
      return Response.json({ draft });
    }
    if (body?.action === "bot") {
      const description = String(body.description || "").trim().slice(0, 2000);
      if (description.length < 4) return Response.json({ code: "bad_request", message: "Describe who you want in a few words." }, { status: 400 });
      await g.supabase.from("usage").insert({ kind: "assist" });
      const { data: prof2 } = await g.supabase.from("profiles").select("region").maybeSingle<{ region: string }>();
      const b = await llm.draftBot(botFromDescriptionPrompt(description, String(body.purpose || "").slice(0, 200), prof2?.region), req.signal);
      const d = cleanDraft({ name: "", purpose: "", bots: [b] }).bots[0];
      return Response.json({ bot: d });
    }
    if (body?.action === "memory_import") {
      const pasted = String(body.text || "").trim().slice(0, 20000);
      if (pasted.length < 10) return Response.json({ code: "bad_request", message: "Paste what the other AI remembers about you first." }, { status: 400 });
      await g.supabase.from("usage").insert({ kind: "assist" });
      const { data: have } = await g.supabase.from("memories").select("content").limit(100);
      const facts = await llm.facts!(memoryImportPrompt(pasted, ((have as { content: string }[]) || []).map((m) => m.content)), req.signal);
      return Response.json({ facts });
    }
    if (body?.action === "persona") {
      const name = String(body.name || "").trim().slice(0, 30);
      if (!name) return Response.json({ code: "bad_request", message: "Give the bot a name first." }, { status: 400 });
      await g.supabase.from("usage").insert({ kind: "assist" });
      const p = await llm.writePersona(personaPrompt(name, String(body.notes || "").slice(0, 2000)), req.signal);
      return Response.json({ tagline: p.tagline.trim().slice(0, 60), persona: p.persona.trim().slice(0, 2000) });
    }
    return Response.json({ code: "bad_request", message: "Unknown action." }, { status: 400 });
  } catch (e) {
    const er = errorCode(e);
    if (er.code !== "cancelled") console.error("assist error", e);
    return Response.json(er, { status: er.code === "busy" ? 429 : 502 });
  }
}
