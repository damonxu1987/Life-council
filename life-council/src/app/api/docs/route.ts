// Attach a document to a council: text files are read directly; PDFs and images are read by Gemini.
import { guard } from "@/lib/guard";
import { errorCode, extractDocument } from "@/lib/llm";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_BYTES = 4 * 1024 * 1024; // Vercel's request limit is 4.5 MB
const TEXT = /^(text\/|application\/(json|csv))/;
const READABLE = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/heic", "image/heif"];

export async function POST(req: Request) {
  const g = await guard();
  if (g instanceof Response) return g;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file"); const councilId = String(form?.get("councilId") || "");
  if (!(file instanceof File) || !councilId) return Response.json({ code: "bad_request", message: "Choose a file to attach." }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ code: "too_big", message: "That file is over 4 MB. Try a smaller file or a screenshot of the important page." }, { status: 413 });
  const { data: council } = await g.supabase.from("councils").select("id").eq("id", councilId).maybeSingle();
  if (!council) return Response.json({ code: "not_found", message: "That council doesn't exist any more." }, { status: 404 });
  const name = (file.name || "document").slice(0, 120);
  const type = file.type || (/\.(txt|md|csv)$/i.test(name) ? "text/plain" : "");
  let content = "";
  try {
    if (TEXT.test(type)) content = (await file.text()).trim();
    else if (READABLE.includes(type)) {
      if (g.used >= g.limit) return Response.json({ code: "limit", message: `You've used today's ${g.limit} replies. Try again tomorrow.` }, { status: 429 });
      await g.supabase.from("usage").insert({ kind: "doc" });
      content = await extractDocument(Buffer.from(await file.arrayBuffer()).toString("base64"), type, name, req.signal);
    } else return Response.json({ code: "type", message: "That file type isn't supported. Use a PDF, an image (PNG, JPG), or a text file. For Word documents, save as PDF first." }, { status: 415 });
  } catch (e) { const er = errorCode(e); return Response.json(er, { status: 502 }); }
  if (!content) return Response.json({ code: "empty", message: "Couldn't find any text in that file." }, { status: 422 });
  const { data, error } = await g.supabase.from("council_docs").insert({ council_id: councilId, name, content: content.slice(0, 60000) }).select("id, name, created_at").single();
  if (error || !data) return Response.json({ code: "save", message: "Couldn't save the document." }, { status: 500 });
  return Response.json({ doc: data, truncated: content.length > 60000 });
}
