"use client";
// "Describe it, get a council": the person describes a topic, the AI drafts a council, and every bot can be edited before it is created.
import { useEffect, useRef, useState } from "react";
import type { supabaseBrowser } from "@/lib/supabase/client";
import type { Bot, BotDraft, Council, CouncilDraft, Style, Tier } from "@/lib/types";
import { BIG_COUNCIL, defaultMode } from "@/lib/council";
import { PACKS } from "@/lib/packs";
import { byVendor, loadModels, priceLabel, type ModelsInfo } from "@/lib/models-client";
import { FITS, modelForFit } from "@/lib/fit";

export const COLORS = ["#2f7fd8", "#e88a10", "#6b5bd6", "#d93b72", "#8a6a3b", "#3d4a52", "#2a9d8f", "#c2410c", "#4d7c0f", "#0891b2"];
const EXAMPLES = [
  "Should I take a job offer in Singapore and move away from my parents?",
  "My co-founder and I disagree about raising money. Help me think it through.",
  "I want to get fit after 40 but keep giving up.",
  "Planning a wedding on a tight budget with two very different families.",
  "Should I go back to school for a master's degree at 32?",
  "Helping my teenage son who is struggling at school.",
];
type Draft = BotDraft & { key: number; color: string; tier: Tier; model?: string };
type SB = ReturnType<typeof supabaseBrowser>;

export default function Wizard({ sb, bots, onCreated, onManual, onStarter }: {
  sb: SB; bots: Bot[];
  onCreated: (c: Council, newBots: Bot[]) => void; onManual: () => void; onStarter?: () => void;
}) {
  const [desc, setDesc] = useState("");
  const [stage, setStage] = useState<"describe" | "loading" | "review">("describe");
  const [name, setName] = useState(""); const [purpose, setPurpose] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [extra, setExtra] = useState<string[]>([]);
  const [err, setErr] = useState(""); const [saving, setSaving] = useState(false);
  const [models, setModels] = useState<ModelsInfo | null>(null);
  useEffect(() => { loadModels().then(setModels); }, []);
  // A draft's model: what the person picked, else the one matched to the bot's behaviour (fit), else Gemini.
  const modelOf = (d: Draft) => d.model ?? (models?.enabled ? modelForFit(d.fit, models.picks) : "");
  const keyN = useRef(0); const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (window.innerWidth > 800) box.current?.focus(); }, []);
  useEffect(() => { const t = box.current; if (t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 220) + "px"; } }, [desc]);

  async function suggest() {
    const d = desc.trim(); if (d.length < 8) { setErr("Describe it in a sentence or two."); return; }
    setErr(""); setStage("loading");
    try {
      const res = await fetch("/api/assist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "council", description: d }) });
      if (res.status === 401) { window.location.href = "/login"; return; }
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.draft) { setErr(j.message || "Couldn't design a council. Try again."); setStage("describe"); return; }
      const dr = j.draft as CouncilDraft;
      setName(dr.name); setPurpose(dr.purpose);
      setDrafts(dr.bots.map((b, i) => ({ ...b, key: ++keyN.current, color: COLORS[i % COLORS.length], tier: "default" as Tier })));
      setStage("review");
    } catch { setErr("Connection lost. Try again."); setStage("describe"); }
  }
  function usePack(id: string) {
    const p = PACKS.find((x) => x.id === id); if (!p) return;
    setErr(""); setName(p.name + " council"); setPurpose(p.purpose);
    setDrafts(p.bots.map((b) => ({ ...b, key: ++keyN.current, tier: "default" as Tier })));
    setStage("review");
  }
  const upd = (k: number, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === k ? { ...d, ...patch } : d)));
  const addBlank = () => setDrafts((ds) => [...ds, { key: ++keyN.current, name: "", tagline: "", persona: "", style: "balanced", tier: "default", color: COLORS[ds.length % COLORS.length] }]);

  async function create() {
    const ready = drafts.filter((d) => d.name.trim() && d.persona.trim());
    if (!name.trim()) { setErr("Give the council a name."); return; }
    if (!ready.length && !extra.length) { setErr("Keep at least one bot with a name and personality."); return; }
    if (ready.length < drafts.length) { setErr("Each bot needs a name and a personality, or remove the empty ones."); return; }
    setSaving(true); setErr("");
    let newBots: Bot[] = [];
    if (ready.length) {
      const { data, error } = await sb.from("bots").insert(ready.map((d) => ({ name: d.name.trim().slice(0, 30), tagline: d.tagline.trim().slice(0, 60), persona: d.persona.trim().slice(0, 2000), color: d.color, style: d.style, tier: d.tier, avatar: (d.avatar || "").slice(0, 8), model: modelOf(d).slice(0, 120) }))).select();
      if (error || !data) { setSaving(false); setErr("Couldn't save the bots: " + (error?.message || "unknown error")); return; }
      newBots = data as Bot[];
    }
    const { data: c, error: ce } = await sb.from("councils").insert({ name: name.trim().slice(0, 40), purpose: purpose.trim().slice(0, 200), member_ids: [...newBots.map((b) => b.id), ...extra], mode: defaultMode(newBots.length + extra.length) }).select().single();
    setSaving(false);
    if (ce || !c) { setErr("Couldn't save the council: " + (ce?.message || "unknown error")); return; }
    onCreated(c as Council, newBots);
  }

  if (stage !== "review") return (
    <div className="wiz">
      <div className="hello" style={{ paddingTop: "8vh" }}>
        <h1>What do you want to talk through?</h1>
        <p>Describe the decision or situation. You&apos;ll get 3–5 advisors made for it, and you can change any of them before you start.</p>
      </div>
      <div className="box wizbox">
        <textarea ref={box} rows={3} maxLength={2000} value={desc} disabled={stage === "loading"} aria-label="Describe your topic"
          placeholder="e.g. I've been offered a job in Singapore. My parents are getting older and I'm not sure if I should go."
          onChange={(e) => setDesc(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); suggest(); } }} />
        <div className="brow"><span className="hint">Private to you. Uses 1 of your daily replies.</span>
          <button type="button" className="btn pri" style={{ marginLeft: "auto" }} disabled={stage === "loading" || desc.trim().length < 8} onClick={suggest}>{stage === "loading" ? "Designing your council…" : "Suggest my council"}</button></div>
      </div>
      {err && <p className="errtxt" style={{ textAlign: "center" }}>{err}</p>}
      {stage === "loading" ? (
        <div className="cards" aria-hidden>{[0, 1, 2, 3].map((i) => <div key={i} className="bcard skel" />)}</div>
      ) : (
        <>
          <div className="chips" style={{ marginTop: 14 }}>{EXAMPLES.map((x) => <button key={x} type="button" className="pill" onClick={() => setDesc(x)}>{x}</button>)}</div>
          <div className="packs-head">Or start from a ready-made pack</div>
          <div className="packs">{PACKS.map((p) => (
            <button key={p.id} type="button" className="pack" onClick={() => usePack(p.id)}>
              <span className="pemoji" aria-hidden>{p.emoji}</span><b>{p.name}</b><small>{p.blurb}</small>
              <span className="pbots">{p.bots.map((b) => <span key={b.name} className="av sm" style={{ background: b.color }} title={b.name}>{b.avatar || b.name[0]}</span>)}</span>
            </button>))}
          </div>
          <p className="alt">or <button type="button" onClick={onManual}>build a council by hand</button>{onStarter && <> · <button type="button" onClick={onStarter}>use the 7 starter bots</button></>}</p>
        </>
      )}
    </div>
  );

  return (
    <div className="wiz">
      <div className="rev-head">
        <input className="cname" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label="Council name" />
        <input className="cpurpose" value={purpose} maxLength={200} onChange={(e) => setPurpose(e.target.value)} aria-label="What this council is for" placeholder="What is this council for?" />
        <p className="hint">Here&apos;s your suggested council. Change anything: names, personalities, colours, how much they say. Remove the ones you don&apos;t want.</p>
      </div>
      <div className="cards">
        {drafts.map((d) => (
          <div key={d.key} className="bcard" style={{ borderTopColor: d.color }}>
            <div className="bc-top">
              <button type="button" className="av" style={{ background: d.color }} title="Change colour" aria-label="Change colour"
                onClick={() => upd(d.key, { color: COLORS[(COLORS.indexOf(d.color) + 1) % COLORS.length] })}>{d.avatar || (d.name || "?")[0].toUpperCase()}</button>
              <input value={d.name} maxLength={30} placeholder="Name" aria-label="Bot name" onChange={(e) => upd(d.key, { name: e.target.value })} />
              <button type="button" className="x" aria-label={`Remove ${d.name || "bot"}`} onClick={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}>Remove</button>
            </div>
            <input className="tl" value={d.tagline} maxLength={60} placeholder="Tagline" aria-label="Tagline" onChange={(e) => upd(d.key, { tagline: e.target.value })} />
            <textarea value={d.persona} maxLength={2000} rows={4} placeholder="Personality: how they think, talk and push back" aria-label="Personality" onChange={(e) => upd(d.key, { persona: e.target.value })} />
            <div className="bc-row">
              <select value={d.style} aria-label="Reply length" onChange={(e) => upd(d.key, { style: e.target.value as Style })}><option value="brief">Brief replies</option><option value="balanced">Balanced replies</option><option value="detailed">Detailed replies</option></select>
              <select value={d.tier} aria-label="Thinking" onChange={(e) => upd(d.key, { tier: e.target.value as Tier })}><option value="quick">Fast thinking</option><option value="default">Balanced thinking</option><option value="complex">Deep thinking</option></select>
              {models?.enabled && models.models.length > 0 && (
                <select value={modelOf(d)} aria-label="AI model" onChange={(e) => upd(d.key, { model: e.target.value })}>
                  <option value="">Gemini (default)</option>
                  {byVendor(models.models).map(([v, ms]) => <optgroup key={v} label={v}>{ms.map((m) => <option key={m.id} value={m.id}>{m.name} · {priceLabel(m)}</option>)}</optgroup>)}
                </select>)}
            </div>
            {models?.enabled && d.model === undefined && d.fit && <p className="hint fitwhy">{modelOf(d) ? `Matched to ${FITS[d.fit].label}: ${FITS[d.fit].why}.` : `Uses Gemini: ${FITS.gemini.why}.`} Change it above.</p>}
          </div>
        ))}
        <button type="button" className="bcard addcard" onClick={addBlank}>+ Add another bot</button>
      </div>
      {!!bots.length && (
        <div className="mine"><span className="hint">Also seat your existing bots:</span>
          {bots.map((b) => <button key={b.id} type="button" className={"pill" + (extra.includes(b.id) ? " on" : "")} aria-pressed={extra.includes(b.id)}
            onClick={() => setExtra((x) => (x.includes(b.id) ? x.filter((y) => y !== b.id) : [...x, b.id]))}><span className="dot" style={{ background: b.color }} />{b.name}</button>)}
        </div>
      )}
      {drafts.length + extra.length > BIG_COUNCIL && <p className="bignote">Big council ({drafts.length + extra.length} bots). It starts on <b>Best fit replies</b>, so only the 1–2 most relevant bots answer each message. If you switch to Everyone, each message uses {drafts.length + extra.length} replies. 3–5 bots usually works best.</p>}
      {err && <p className="errtxt">{err}</p>}
      <div className="rev-foot">
        <button type="button" className="btn" onClick={() => setStage("describe")}>Back</button>
        <button type="button" className="btn" onClick={suggest} title="Get a different suggestion for the same description">Suggest again</button>
        <button type="button" className="btn pri" disabled={saving} onClick={create}>{saving ? "Creating…" : `Create council (${drafts.length + extra.length} bots)`}</button>
      </div>
    </div>
  );
}
