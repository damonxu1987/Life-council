"use client";
import { byVendor, loadModels, priceLabel, type ModelsInfo } from "@/lib/models-client";
import { FITS, modelForFit, presetPlan, PRESETS, replyCost, type Fit } from "@/lib/fit";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Bot, ChatEvent, Council, Decision, DiscussionStyle, Doc, Memory, Msg, Style, Tier, Vote } from "@/lib/types";
import Wizard from "./Wizard";
import InstallButton from "./Install";
import { BIG_COUNCIL, defaultMode, DISCUSSION_STYLES, MODERATOR } from "@/lib/council";

const COLORS = ["#2f7fd8", "#e88a10", "#6b5bd6", "#d93b72", "#8a6a3b", "#3d4a52", "#2a9d8f", "#c2410c", "#4d7c0f", "#0891b2"];
const TEMPLATES: Omit<Bot, "id" | "tier">[] = [
  { name: "Pragmatist", color: "#2f7fd8", tagline: "Money, time and what's actually doable", persona: "You care about what is actually doable: money, time, logistics and second-order effects. You turn vague wishes into plans and numbers.", style: "balanced" },
  { name: "Optimist", color: "#e88a10", tagline: "Sees the upside and the growth", persona: "You look for upside and opportunities: skills, money, network, experiences. You push back on fear-driven reasoning with concrete best-case scenarios and quick ways to test the idea, without ignoring real risks.", style: "balanced" },
  { name: "Skeptic", color: "#6b5bd6", tagline: "Devil's advocate, finds the blind spots", persona: "You are the devil's advocate. You look for risks, hidden assumptions and blind spots, and stress-test every plan, including your own.", style: "balanced" },
  { name: "Empath", color: "#d93b72", tagline: "Feelings, people and wellbeing", persona: "You focus on feelings and relationships, the user's and the people around them. You're warm but practical: you help them name what they actually want and suggest the exact words for a hard conversation.", style: "balanced" },
  { name: "Long-Game Planner", avatar: "📈", color: "#8a6a3b", tagline: "Where this leaves you in 5 years", persona: "You think 3-10 years ahead in concrete terms: career trajectory, savings, relationships and health. You sketch best, likely and worst-case scenarios with rough numbers and ask what would make the person regret this choice in 2030.", style: "balanced" },
  { name: "Coach", color: "#2a9d8f", tagline: "Turns talk into a next step", persona: "You are an upbeat, direct coach. You ask sharp questions and always end with one small concrete action the user can take today.", style: "brief" },
  { name: "Future Me", color: "#0891b2", tagline: "You, ten years from now", persona: "You are the user ten years from now, texting back with hindsight. You're specific about what actually mattered (money, people, health, skills) and what turned out not to, and you give one practical thing to do now.", style: "balanced" },
];
const STARTERS = ["Should I move to a new city for a job?", "How do I tell a friend I'm hurt without ruining things?", "I want to change careers at 35. Where do I start?"];

// How long each reply's model took (this session only), shown under the reply so slow advisors are easy to spot.
const timings = new Map<number, { first: number; total: number; wait?: number; load?: number; pick?: number }>();
type Item = Msg | { role: "error"; head: string; content: string; key: number } | { role: "info"; content: string; key: number };
type Sheet = null | { kind: "bot"; bot?: Bot; draft?: Partial<Bot>; then?: (id: string) => void } | { kind: "council"; council?: Council; preselect?: string[] } | { kind: "advisors" };

const Icon = ({ d }: { d: string }) => <svg className="i" viewBox="0 0 24 24" aria-hidden><path d={d} /></svg>;
const IC = { share: "M12 15V3M8 7l4-4 4 4M5 11v9h14v-9", brain: "M9 4a3 3 0 00-3 3 3 3 0 00-2 5 3 3 0 002 5 3 3 0 006 1V5a2 2 0 00-3-1zM15 4a3 3 0 013 3 3 3 0 012 5 3 3 0 01-2 5 3 3 0 01-6 1", wa: "M12 3a9 9 0 00-7.8 13.5L3 21l4.6-1.2A9 9 0 1012 3zM8.5 8.5c.3-.7.7-.7 1-.7h.6c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.4 0 .6l-.5.7c-.1.2-.2.3 0 .6.5.9 1.6 2 2.6 2.5.3.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.8.9c.3.1.4.2.4.4 0 .5-.2 1.2-.6 1.5-.5.5-1.6.9-3.2.3-2-.8-3.7-2.6-4.5-4.2-.6-1.4-.3-2.5.1-3z", style: "M4 6h16M4 12h10M4 18h6M18 14l2 2-4 4h-2v-2z", people: "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20a6 6 0 0112 0M16 11a3 3 0 100-6M18 20a6 6 0 00-3-5.2", minus: "M5 12h14", plus: "M12 5v14M5 12h14", up: "M12 19V5M6 11l6-6 6 6", menu: "M4 7h16M4 12h16M4 17h16", edit: "M4 20h4L19 9l-4-4L4 16z", chat: "M5 18l-1 3 4-2h9a3 3 0 003-3V7a3 3 0 00-3-3H7a3 3 0 00-3 3v8a3 3 0 001 2.2", sum: "M5 6h14M5 12h10M5 18h6", compose: "M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z", dots: "M12 5h.01M12 12h.01M12 19h.01", mic: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3", copy: "M9 9h10v10H9zM5 15V5h10", check: "M5 12l5 5L20 7", review: "M9 11l2 2 4-4M4 5h16v11H8l-4 4z", ask: "M9.1 9a3 3 0 015.8 1c0 2-3 3-3 3M12 17h.01M12 22a10 10 0 100-20 10 10 0 000 20z", debate: "M4 6h7v6H7l-3 3zM20 10h-7v6h4l3 3zM11 9h2", clip: "M21 11l-8.5 8.5a5 5 0 01-7-7L14 4a3.5 3.5 0 015 5l-8.5 8.5a2 2 0 01-3-3L15 7", book: "M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 5v16M8 7h7", trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3", speak: "M11 5L6 9H3v6h3l5 4zM15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13", stopc: "M6 6h12v12H6z", reply: "M10 9V5l-7 7 7 7v-4c5 0 8 1.5 10 5-1-5-4-10-10-11z" };
const Av = ({ b, sm, lg }: { b: Pick<Bot, "name" | "color"> & { avatar?: string }; sm?: boolean; lg?: boolean }) => <span className={"av" + (sm ? " sm" : "") + (lg ? " lg" : "") + (b.avatar ? " emo" : "")} style={{ background: b.color }}>{b.avatar || (b.name || "?")[0].toUpperCase()}</span>;
const EMOJIS = ["🧭", "💼", "💰", "🛡️", "🔍", "💛", "🎯", "🌱", "🏅", "🧪", "🤝", "⚓", "☕", "🌏", "🏠", "📋", "🏺", "🦉", "🦁", "🐢", "🌙", "🔥", "🎨", "📚", "⚖️", "🧘", "👵", "👴", "🧒", "🤖"];

export default function App({ email, limit }: { email: string; limit: number }) {
  const sb = useMemo(() => supabaseBrowser(), []);
  const [bots, setBots] = useState<Bot[]>([]);
  const [councils, setCouncils] = useState<Council[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [live, setLive] = useState<{ name: string; color: string; avatar?: string; host?: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [drawer, setDrawer] = useState(false);
  const [used, setUsed] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [wiz, setWiz] = useState(false);
  const [menu, setMenu] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [cpage, setCpage] = useState(false);
  const [confirm, setConfirm] = useState<null | { title: string; body: string; label: string; run: () => Promise<void> | void }>(null);
  const [rowMenu, setRowMenu] = useState<string | null>(null);
  const [debateOpen, setDebateOpen] = useState(false);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [uploading, setUploading] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [journal, setJournal] = useState(false);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [recordFor, setRecordFor] = useState<null | { question: string; options: string[] }>(null);
  const [reviewing, setReviewing] = useState<Decision | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [memOpen, setMemOpen] = useState(false);
  const [memCount, setMemCount] = useState<number | null>(null);
  const [styleOpen, setStyleOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [plus, setPlus] = useState(false);
  const { speech, listening, toggle: toggleMic } = useSpeech(text, setText);
  // App shortcut "New council" opens /?new=1
  useEffect(() => { if (new URLSearchParams(window.location.search).get("new") === "1") { setWiz(true); window.history.replaceState(null, "", "/"); } }, []);
  // Phone/PWA back button: close the top layer (dialog, menu, sidebar, page) instead of leaving the app.
  // A guard history entry is kept on top; each back press is handled here and the guard is put back.
  const backRef = useRef<() => void>(() => {});
  backRef.current = () => {
    if (confirm) return setConfirm(null);
    if (reviewing) return setReviewing(null);
    if (recordFor) return setRecordFor(null);
    if (debateOpen) return setDebateOpen(false);
    if (aboutOpen) return setAboutOpen(false);
    if (memOpen) return setMemOpen(false);
    if (styleOpen) return setStyleOpen(false);
    if (inviteOpen) return setInviteOpen(false);
    if (sheet) return setSheet(null);
    if (menu || plus || rowMenu) { setMenu(false); setPlus(false); setRowMenu(null); return; }
    if (drawer) return setDrawer(false);
    if (busy) return; // a reply is streaming: stay in the chat
    if (active || gallery || cpage || journal || wiz) {
      const wasChat = !!active;
      setActive(null); setGallery(false); setCpage(false); setJournal(false); setWiz(false);
      if (wasChat && window.innerWidth <= 800) setDrawer(true); // back from a chat shows the council list
    }
  };
  useEffect(() => {
    const arm = () => { if (!(window.history.state && window.history.state.lcGuard)) window.history.pushState({ lcGuard: 1 }, ""); };
    const onPop = () => { backRef.current(); arm(); };
    arm();
    window.addEventListener("popstate", onPop);
    // Browsers may skip history entries added without a tap, so re-arm on the first touch too.
    window.addEventListener("pointerdown", arm, true);
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("pointerdown", arm, true); };
  }, []);
  const ctl = useRef<AbortController | null>(null);
  // A message typed while the Moderator is still writing: the Moderator is stopped and this is sent right after.
  const pending = useRef<string | null>(null);
  const conv = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const keyN = useRef(0);

  const botMap = useMemo(() => Object.fromEntries(bots.map((b) => [b.id, b])), [bots]);
  const council = councils.find((c) => c.id === active) || null;
  const members = council ? council.member_ids.map((id) => botMap[id]).filter(Boolean) : [];

  // Sidebar "My bots": collapsible (remembered), searchable, members of the open council first and marked.
  const [botsOpen, setBotsOpen] = useState(false);
  const [botQ, setBotQ] = useState("");
  useEffect(() => { if (localStorage.getItem("lc.botsOpen") === "1") setBotsOpen(true); }, []); // hidden until the person opens the list
  const [credit, setCredit] = useState<{ remaining: number | null; low: boolean } | null>(null);
  useEffect(() => { fetch("/api/credits").then((r) => (r.ok ? r.json() : null)).then(setCredit).catch(() => {}); }, [active]);
  const toggleBots = () => setBotsOpen((o) => { localStorage.setItem("lc.botsOpen", o ? "0" : "1"); return !o; });
  const sideBots = useMemo(() => {
    const q = botQ.trim().toLowerCase();
    const inC = (b: Bot) => (council && !council.direct && council.member_ids.includes(b.id) ? 0 : 1);
    return bots.filter((b) => !q || (b.name + " " + b.tagline).toLowerCase().includes(q)).sort((a, b) => inC(a) - inC(b));
  }, [bots, botQ, council]);
  const refreshUsage = useCallback(async () => {
    const { count } = await sb.from("usage").select("id", { count: "exact", head: true }).gte("created_at", new Date(Date.now() - 864e5).toISOString());
    setUsed(count ?? 0);
  }, [sb]);

  useEffect(() => {
    (async () => {
      const [b, c] = await Promise.all([sb.from("bots").select("*").order("created_at"), sb.from("councils").select("*").order("last_message_at", { ascending: false })]);
      if (b.error || c.error) setNote("Couldn't load your data. Check the database setup.");
      setBots((b.data as Bot[]) || []); setCouncils((c.data as Council[]) || []); setLoaded(true);
      refreshUsage();
      sb.from("decisions").select("*").order("review_at").then(({ data }) => setDecisions((data as Decision[]) || []));
      sb.from("memories").select("id", { count: "exact", head: true }).then(({ count }) => setMemCount(count ?? 0));
    })();
  }, [sb, refreshUsage]);

  useEffect(() => {
    setDocs([]);
    if (!active) return;
    sb.from("council_docs").select("id, name, created_at").eq("council_id", active).order("created_at").then(({ data }) => setDocs((data as Doc[]) || []));
  }, [active, sb]);

  useEffect(() => {
    if (!active) { setItems([]); return; }
    let gone = false;
    sb.from("messages").select("*").eq("council_id", active).order("id", { ascending: false }).limit(200).then(({ data }) => { if (!gone) setItems(((data as Msg[]) || []).reverse()); });
    return () => { gone = true; };
  }, [active, sb]);

  const scrollEnd = (force?: boolean) => requestAnimationFrame(() => { const v = conv.current; if (v && (force || v.scrollHeight - v.scrollTop - v.clientHeight < 220)) v.scrollTop = v.scrollHeight; });
  useEffect(() => { scrollEnd(true); }, [active, items.length]);
  useEffect(() => { scrollEnd(); }, [live?.text]);
  useEffect(() => { const t = box.current; if (t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 220) + "px"; } }, [text]);

  const pushErr = (head: string, content: string) => setItems((x) => [...x, { role: "error", head, content, key: ++keyN.current }]);
  const pushInfo = (content: string) => setItems((x) => [...x, { role: "info", content, key: ++keyN.current }]);

  async function talk(action: "send" | "more" | "summarize" | "review" | "ask" | "debate", msg?: string) {
    if (!council || busy) return;
    const ac = new AbortController(); ctl.current = ac; setBusy(true);
    let cur: { name: string; color: string; avatar?: string; host?: boolean; text: string } | null = null;
    // Time from tapping Send to the first text showing, split into server steps, attached to the first reply shown.
    const sentAt = Date.now(); let waited = -1; let sv: { load?: number; pick?: number } = {};
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ councilId: council.id, action, text: msg, who: council.direct ? "all" : council.mode }), signal: ac.signal });
      if (res.status === 401) { window.location.href = "/login"; return; }
      if (!res.ok || !res.body) { const j = await res.json().catch(() => ({})); pushErr("Couldn't get a reply.", j.message || `Server error ${res.status}.`); return; }
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1); if (!line.trim()) continue;
          const e = JSON.parse(line) as ChatEvent;
          if (e.t === "msg") setItems((x) => [...x, e.msg]);
          else if (e.t === "timing") sv = { ...sv, ...(e.load != null ? { load: e.load } : {}), ...(e.pick != null ? { pick: e.pick } : {}) };
          else if (e.t === "start") { if (waited < 0 && action === "send") waited = Date.now() - sentAt; const hb = e.botId === MODERATOR.id; cur = { name: e.name, color: hb ? MODERATOR.color : botMap[e.botId]?.color || "#888", avatar: hb ? MODERATOR.avatar : botMap[e.botId]?.avatar, host: hb, text: "" }; setLive(cur); }
          else if (e.t === "delta" && cur) { const c0 = cur as { name: string; color: string; avatar?: string; host?: boolean; text: string }; cur = { ...c0, text: c0.text + e.text }; setLive(cur); }
          else if (e.t === "end") { cur = null; setLive(null); if (e.ms && e.msg.id) { timings.set(e.msg.id, waited >= 0 ? { ...e.ms, wait: waited, ...sv } : e.ms); waited = -1; } setItems((x) => [...x, e.msg]); }
          else if (e.t === "error") pushErr(e.code === "limit" ? "Daily limit reached." : e.code === "no_bots" || e.code === "empty" ? "Not yet." : "Couldn't get a reply.", e.message);
        }
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") {
        // Cut off for a new message: keep what the Moderator wrote so far on screen (the server saves it too).
        const c = cur as { host?: boolean; text: string } | null;
        if (pending.current && c?.host && c.text.trim()) { const kept: Msg = { role: "host", bot_name: MODERATOR.name, content: c.text.trim() + " …" }; setItems((x) => [...x, kept]); }
        else if (!pending.current) pushInfo("Stopped.");
      } else pushErr("Connection lost.", "Check your internet and try again.");
    } finally {
      setLive(null); setBusy(false); ctl.current = null; refreshUsage();
      const next = pending.current; if (next) { pending.current = null; setTimeout(() => talk("send", next), 0); }
      setCouncils((cs) => [...cs].map((c) => c.id === council.id ? { ...c, last_message_at: new Date().toISOString() } : c).sort((a, b) => (b.last_message_at || "").localeCompare(a.last_message_at || "")));
    }
  }
  // While the advisors are writing, the button is Stop. Once only the Moderator is left, the person can type and
  // send: the Moderator is cut off (what it wrote so far is kept) and the new message goes out.
  const hostOnly = busy && !!live?.host;
  function send() {
    const t = text.trim();
    if (busy) { if (hostOnly && t) { pending.current = t; setText(""); } ctl.current?.abort(); return; }
    if (!t || !council) return;
    if (!members.length) { pushErr("This council has no bots.", "Use Edit (top right) to seat some bots first."); return; }
    setText(""); talk("send", t);
  }

  async function saveCouncilMode(mode: string) {
    if (!council) return;
    setCouncils((cs) => cs.map((c) => c.id === council.id ? { ...c, mode } : c));
    await sb.from("councils").update({ mode }).eq("id", council.id);
  }
  function open(id: string) { setActive(id); setWiz(false); setGallery(false); setCpage(false); setJournal(false); setRowMenu(null); setDrawer(false); setTimeout(() => window.innerWidth > 800 && box.current?.focus(), 50); }

  async function seedBots(): Promise<Bot[]> {
    const { data, error } = await sb.from("bots").insert(TEMPLATES.map((t) => ({ ...t, tier: "default" }))).select();
    if (error || !data) { setNote("Couldn't create the starter bots."); return []; }
    const nb = data as Bot[]; setBots((b) => [...b, ...nb]); return nb;
  }
  async function seed() {
    const nb = await seedBots(); if (!nb.length) return;
    const { data } = await sb.from("councils").insert({ name: "Life Council", purpose: "Helping me think through life decisions from very different angles", member_ids: nb.slice(0, 5).map((b) => b.id) }).select().single();
    if (data) { setCouncils((c) => [data as Council, ...c]); open((data as Council).id); }
  }

  const fresh = loaded && !councils.length;
  const showWizard = !council && loaded && !gallery && !cpage && !journal && (wiz || fresh);
  const newCouncil = () => { if (busy) return; setActive(null); setGallery(false); setCpage(false); setJournal(false); setWiz(true); setDrawer(false); };
  const openGallery = () => { if (busy) return; setActive(null); setWiz(false); setCpage(false); setJournal(false); setGallery(true); setDrawer(false); };
  const openJournal = () => { if (busy) return; setActive(null); setWiz(false); setCpage(false); setGallery(false); setJournal(true); setDrawer(false); };
  const openCouncilsPage = () => { if (busy) return; setActive(null); setWiz(false); setGallery(false); setJournal(false); setCpage(true); setDrawer(false); };
  const today = new Date().toISOString().slice(0, 10);
  const dueCount = decisions.filter((d) => !d.reviewed_at && d.review_at <= today).length;
  async function attach(file: File) {
    if (!council) return;
    setUploading(file.name);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("councilId", council.id);
      const res = await fetch("/api/docs", { method: "POST", body: fd }); const j = await res.json().catch(() => ({}));
      if (!res.ok) pushErr("Could not attach that file.", j.message || `Error ${res.status}.`);
      else { setDocs((d) => [...d, j.doc]); pushInfo(`Attached ${j.doc.name}. Your bots will read it${j.truncated ? " (it was long, so only the first part is used)" : ""}.`); refreshUsage(); }
    } catch { pushErr("Could not attach that file.", "Connection lost. Try again."); }
    setUploading("");
  }
  async function deleteCouncils(ids: string[]) {
    if (!ids.length) return;
    const { error } = await sb.from("councils").delete().in("id", ids);
    if (error) { setNote("Couldn't delete: " + error.message); return; }
    setCouncils((x) => x.filter((c) => !ids.includes(c.id)));
    if (active && ids.includes(active)) setActive(null);
  }
  async function deleteBots(ids: string[]) {
    if (!ids.length) return;
    const { error } = await sb.from("bots").delete().in("id", ids);
    if (error) { setNote("Couldn't delete: " + error.message); return; }
    setBots((x) => x.filter((b) => !ids.includes(b.id)));
    const gone: string[] = [];
    for (const c of councils.filter((c) => c.member_ids.some((id) => ids.includes(id)))) {
      const rest = c.member_ids.filter((id) => !ids.includes(id));
      if (c.direct) gone.push(c.id);
      else { await sb.from("councils").update({ member_ids: rest }).eq("id", c.id); setCouncils((x) => x.map((y) => (y.id === c.id ? { ...y, member_ids: rest } : y))); }
    }
    if (gone.length) await deleteCouncils(gone);
  }
  const askDeleteCouncils = (ids: string[]) => {
    const names = councils.filter((c) => ids.includes(c.id)).map((c) => c.name);
    setConfirm({ title: ids.length === 1 ? `Delete "${names[0]}"?` : `Delete ${ids.length} councils?`, body: "Their chats are deleted too. Your bots stay in My bots.", label: "Delete", run: () => deleteCouncils(ids) });
  };
  const askDeleteBots = (ids: string[]) => {
    const names = bots.filter((b) => ids.includes(b.id)).map((b) => b.name);
    setConfirm({ title: ids.length === 1 ? `Delete ${names[0]}?` : `Delete ${ids.length} bots?`, body: "They're removed from every council. Their 1:1 chats are deleted. Past replies in group chats stay.", label: "Delete", run: () => deleteBots(ids) });
  };
  async function saveStyle(st: DiscussionStyle) {
    if (!council) return;
    const { data, error } = await sb.from("councils").update({ style: st }).eq("id", council.id).select().single();
    if (error || !data) return pushErr("Couldn't change the style.", error?.message || "Try again.");
    setCouncils((x) => x.map((y) => (y.id === council.id ? (data as Council) : y)));
    pushInfo(`Discussion style: ${DISCUSSION_STYLES.find((x) => x.id === st)?.label}. Your advisors will talk this way from your next message.`);
  }
  async function addToCouncil(cid: string, botId: string) {
    const c0 = councils.find((c) => c.id === cid);
    if (c0 && !c0.member_ids.includes(botId)) {
      const { data } = await sb.from("councils").update({ member_ids: [...c0.member_ids, botId] }).eq("id", cid).select().single();
      if (data) setCouncils((x) => x.map((y) => (y.id === cid ? (data as Council) : y)));
    }
    setSheet({ kind: "advisors" });
  }
  async function openDirect(b: Bot, prefill?: string) {
    let c = councils.find((c) => c.direct && c.member_ids[0] === b.id);
    if (!c) { const { data } = await sb.from("councils").insert({ name: b.name, member_ids: [b.id], direct: true }).select().single(); if (data) { c = data as Council; setCouncils((x) => [c!, ...x]); } }
    if (c) { open(c.id); if (prefill) setText(prefill); }
  }
  return (
    <div className={"app" + (drawer ? " open" : "")}>
      <aside className="side" aria-label="Councils and bots">
        <div className="brand">Life Council</div>
        <button className="newc" type="button" onClick={newCouncil}><Icon d={IC.plus} />New council</button>
        <div className="scroll">
          <div className="sec"><button type="button" className="seclink" onClick={openCouncilsPage}>Councils</button>{councils.length > 0 && <button type="button" onClick={openCouncilsPage}>Manage</button>}</div>
          {councils.length ? councils.map((c) => { const ms = c.member_ids.map((id) => botMap[id]).filter(Boolean); return (
            <div key={c.id} className={"rowitem" + (c.id === active ? " on" : "")}>
              <button type="button" className={"item" + (c.id === active ? " on" : "")} onClick={() => !busy && open(c.id)}>
                <span className="stk">{ms.slice(0, 2).map((b) => <Av key={b.id} b={b} sm />)}</span><span className="t">{c.name}</span><small>{c.direct ? "1:1" : ms.length}</small>
              </button>
              <button type="button" className="rowdots" aria-label={`Options for ${c.name}`} onClick={() => setRowMenu(rowMenu === c.id ? null : c.id)}><Icon d={IC.dots} /></button>
              {rowMenu === c.id && (
                <Popover onClose={() => setRowMenu(null)} className="pop row-pop">
                  <button type="button" onClick={() => { setRowMenu(null); open(c.id); }}><Icon d={IC.chat} />Open</button>
                  <button type="button" onClick={() => { setRowMenu(null); setDrawer(false); c.direct && ms[0] ? setSheet({ kind: "bot", bot: ms[0] }) : setSheet({ kind: "council", council: c }); }}><Icon d={IC.edit} />Edit</button>
                  <button type="button" className="danger" onClick={() => { setRowMenu(null); askDeleteCouncils([c.id]); }}><Icon d={IC.trash} />Delete</button>
                </Popover>
              )}
            </div>); }) : <p className="hint" style={{ padding: "0 8px" }}>{loaded ? "No councils yet." : "Loading…"}</p>}
          <div className="sec">
            <span className="fold"><button type="button" className="chevbtn" aria-expanded={botsOpen} aria-label={botsOpen ? "Hide bots" : "Show bots"} onClick={() => toggleBots()}><span className={"chev" + (botsOpen ? " open" : "")} aria-hidden>›</span></button><button type="button" className="seclink" onClick={openGallery}>My bots</button><small>{bots.length}</small></span>
            <button type="button" onClick={() => setSheet({ kind: "bot" })}>+ New bot</button>
          </div>
          {botsOpen && bots.length > 6 && <input className="sidefind" type="search" placeholder="Find a bot" aria-label="Find a bot" value={botQ} onChange={(e) => setBotQ(e.target.value)} />}
          {botsOpen && sideBots.map((b) => (
            <div key={b.id} className={"rowitem" + (council?.member_ids.includes(b.id) && !council.direct ? " inc" : "")}>
              <button type="button" className="item" title={(council?.member_ids.includes(b.id) && !council.direct ? "In this council · " : "") + b.tagline} onClick={() => setSheet({ kind: "bot", bot: b })}><Av b={b} sm /><span className="t">{b.name}</span>{b.model && <small>{modelShort(b.model)}</small>}</button>
              <button type="button" className="rowdots" aria-label={`Options for ${b.name}`} onClick={() => setRowMenu(rowMenu === "b:" + b.id ? null : "b:" + b.id)}><Icon d={IC.dots} /></button>
              {rowMenu === "b:" + b.id && (
                <Popover onClose={() => setRowMenu(null)} className="pop row-pop">
                  <button type="button" onClick={() => { setRowMenu(null); openDirect(b); }}><Icon d={IC.chat} />Chat 1:1</button>
                  <button type="button" onClick={() => { setRowMenu(null); setDrawer(false); setSheet({ kind: "bot", bot: b }); }}><Icon d={IC.edit} />Edit</button>
                  <button type="button" onClick={() => { setRowMenu(null); setDrawer(false); setSheet({ kind: "bot", draft: { ...b, name: (b.name + " copy").slice(0, 30) } }); }}><Icon d={IC.copy} />Duplicate</button>
                  <button type="button" className="danger" onClick={() => { setRowMenu(null); askDeleteBots([b.id]); }}><Icon d={IC.trash} />Delete</button>
                </Popover>
              )}
            </div>
          ))}
          {botsOpen && botQ && !sideBots.length && <p className="hint" style={{ padding: "0 8px" }}>No bot matches.</p>}
          {botsOpen && bots.length > 6 && <button type="button" className="seeall" onClick={openGallery}>Manage all bots</button>}
        </div>
        <div className="foot">
          <div className="foottiles">
          <button type="button" className="instbtn" onClick={openJournal}><Icon d={IC.book} />Journal{dueCount > 0 && <span className="badge">{dueCount}</span>}</button>
          <button type="button" className="instbtn" onClick={() => { setDrawer(false); setMemOpen(true); }}><Icon d={IC.brain} />Memory{memCount ? <small className="cnt">{memCount}</small> : null}</button>
          <button type="button" className="instbtn" onClick={() => { setDrawer(false); setAboutOpen(true); }}><svg className="i" viewBox="0 0 24 24" aria-hidden><path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0" /></svg>About me</button>
          <button type="button" className="instbtn" onClick={() => { setDrawer(false); setInviteOpen(true); }}><Icon d={IC.share} />Share app</button>
          </div>
          <InstallButton />
          {credit?.remaining != null && <div className={"credit" + (credit.low ? " low" : "")} title="Remaining OpenRouter balance">OpenRouter credit: ${credit.remaining.toFixed(2)}{credit.low && " (low: top up)"}</div>}
          <div className="acct"><span title={email}>{email}</span><form action="/auth/signout" method="post"><button>Sign out</button></form></div>
          {used !== null && <div className="left2">{Math.max(0, limit - used)} of {limit} replies left today</div>}
          {note && <div className="errtxt">{note}</div>}
        </div>
      </aside>
      <div className="scrim" onClick={() => setDrawer(false)} />
      <main className="main">
        <div className="top">
          <button className="fab menu" type="button" aria-label="Open sidebar" onClick={() => setDrawer(true)}><Icon d={IC.menu} /></button>
          {council ? (
            <button type="button" className="tpill" title="Advisors and AI models" onClick={() => (council.direct && members[0] ? setSheet({ kind: "bot", bot: members[0] }) : setSheet({ kind: "advisors" }))}>
              <span className="stk">{members.slice(0, 4).map((b) => <Av key={b.id} b={b} sm />)}</span>
              <span className="tt"><b>{council.name}</b><small>{council.direct ? (members[0]?.tagline || "One-on-one") : `${members.length} advisor${members.length === 1 ? "" : "s"} · ${modeLabel(council.mode, botMap)}${council.style && council.style !== "open" && DISCUSSION_STYLES.some((x) => x.id === council.style) ? " · " + DISCUSSION_STYLES.find((x) => x.id === council.style)!.label : ""}`}</small></span>
            </button>
          ) : <span className="tpill plain"><span className="tt"><b>{showWizard ? "New council" : gallery ? "My bots" : cpage ? "My councils" : journal ? "Decision journal" : "Life Council"}</b></span></span>}
          <span style={{ flex: 1 }} />
          <div className="fab grp">
            {!council && <button type="button" aria-label="New council" title="New council" onClick={newCouncil}><Icon d={IC.compose} /></button>}
            {council && <button type="button" aria-label="More options" title="More options" onClick={() => setMenu((m) => !m)}><Icon d={IC.dots} /></button>}
          </div>
          {menu && council && (
            <Popover onClose={() => setMenu(false)} className="pop menu-pop">
              {!council.direct && <ModePicker council={council} members={members} disabled={busy} onPick={(m) => { saveCouncilMode(m); setMenu(false); }} />}
              {!council.direct && <button type="button" onClick={() => { setMenu(false); setSheet({ kind: "advisors" }); }}><Icon d={IC.people} />Advisors &amp; AI models</button>}
              <button type="button" onClick={() => { setMenu(false); setStyleOpen(true); }}><Icon d={IC.style} />Discussion style<small className="msub">{(DISCUSSION_STYLES.find((x) => x.id === council.style) || DISCUSSION_STYLES[0]).label}</small></button>
              <button type="button" onClick={() => { setMenu(false); council.direct && members[0] ? setSheet({ kind: "bot", bot: members[0] }) : setSheet({ kind: "council", council }); }}><Icon d={IC.edit} />{council.direct ? "Edit bot" : "Edit council"}</button>
              <button type="button" className="danger" disabled={busy} onClick={() => { setMenu(false); askDeleteCouncils([council.id]); }}><Icon d={IC.trash} />Delete {council.direct ? "chat" : "council"}</button>
            </Popover>
          )}
        </div>
        <div className="conv" ref={conv}><div className="col">
          {gallery && !council ? (
            <BotsPage bots={bots} councils={councils} onCreate={() => setSheet({ kind: "bot" })} onChat={openDirect} onEdit={(b) => setSheet({ kind: "bot", bot: b })}
              onDuplicate={(b) => setSheet({ kind: "bot", draft: { ...b, name: (b.name + " copy").slice(0, 30) } })} onDelete={askDeleteBots} />
          ) : journal && !council ? (
            <JournalPage decisions={decisions} councils={councils} today={today} onReview={setReviewing} onOpen={open}
              onDelete={(d) => setConfirm({ title: "Delete this decision?", body: "It is removed from your journal and your bots won't learn from it.", label: "Delete", run: async () => { await sb.from("decisions").delete().eq("id", d.id); setDecisions((x) => x.filter((y) => y.id !== d.id)); } })} />
          ) : cpage && !council ? (
            <CouncilsPage councils={councils} botMap={botMap} onOpen={open} onNew={newCouncil} onEdit={(c) => setSheet({ kind: "council", council: c })} onDelete={askDeleteCouncils} />
          ) : showWizard ? (
            <Wizard sb={sb} bots={bots} onManual={() => setSheet({ kind: "council" })} onStarter={!bots.length ? seed : undefined}
              onCreated={(c, nb) => { setBots((x) => [...x, ...nb]); setCouncils((x) => [c, ...x]); open(c.id); }} />
          ) : !council ? (
            <div className="hello">
              <h1>{loaded ? "Pick a council, or start a new one" : "Loading…"}</h1>
              <p>Each council is its own group chat with the bots you choose.</p>
              <div className="chips">
                <button type="button" className="btn pri" onClick={newCouncil}>New council</button>
                <button type="button" className="btn" onClick={() => setSheet({ kind: "bot" })}>Create a bot</button>
              </div>
            </div>
          ) : !items.length && !live ? (
            <div className="hello">
              {council.direct && <span className="stk">{members.map((b) => <button key={b.id} type="button" className="avbtn" title={`Edit ${b.name}`} onClick={() => setSheet({ kind: "bot", bot: b })}><Av b={b} lg /></button>)}</span>}
              <h1>{council.direct ? `Talk with ${members[0]?.name ?? "your bot"}` : "What's on your mind?"}</h1>
              <p>{council.purpose || (members.length ? (council.direct ? members[0].tagline : "Your advisors are listening.") : "This council has no bots yet. Use Edit to add some.")}</p>
              {council.direct ? null : (
                <div className="advcards">{members.map((b) => (
                  <button key={b.id} type="button" className="advcard" title={`Edit ${b.name}`} onClick={() => setSheet({ kind: "bot", bot: b })}>
                    <Av b={b} /><b>{b.name}</b><small>{b.tagline}</small><span className="mtag">{b.model ? modelShort(b.model) : "Gemini"}</span>
                  </button>))}
                  <button type="button" className="advcard add" onClick={() => setSheet({ kind: "advisors" })}><span className="plusbig">+</span><b>Manage</b><small>Add, remove, AI models</small></button>
                </div>)}
              <div className="chips">{STARTERS.slice(0, council.direct ? 3 : 2).map((s) => <button key={s} type="button" className="pill" onClick={() => { setText(s); box.current?.focus(); }}>{s}</button>)}</div>
            </div>
          ) : null}
          {council && items.map((m) => <MsgView key={"id" in m && m.id ? m.id : "key" in m ? "k" + m.key : Math.random()} m={m} botMap={botMap} onBot={(b) => setSheet({ kind: "bot", bot: b })} onRecord={(s) => setRecordFor({ question: [...items].reverse().find((x) => x.role === "user")?.content.replace(/^Debate: /, "") || council.name, options: (s.options || []).map((o) => o.title) })} onShare={(s) => shareWhatsApp(summaryShareText(council.name, [...items].reverse().find((x) => x.role === "user")?.content.replace(/^Debate: /, "") || "", s))} onPrivate={council.direct ? undefined : (b, q) => openDirect(b, `About what you said in "${council.name}": "${q.length > 220 ? q.slice(0, 220) + "…" : q}"\n\n`)} />)}
          {busy && !live && <div className="bot"><div className="tx wait">Thinking</div></div>}
          {live && <div className={"bot" + (live.host ? " host" : "")}><div className="hd"><Av b={live} /><span className="nm">{live.name}</span>{live.host && <span className="htag">asks you</span>}</div><div className={"tx" + (live.text ? "" : " wait")}>{live.text || "Thinking"}</div></div>}
        </div></div>
        {council && (
          <div className="dock">
            {!busy && !plus && !menu && !text && items.length > 0 && ["bot", "host", "summary"].includes(items[items.length - 1].role) && (
              <div className="qchips" aria-label="Next steps">
                {!council.direct && <button type="button" onClick={() => talk("more")}><Icon d={IC.chat} />Keep talking</button>}
                {items[items.length - 1].role !== "summary" && <button type="button" onClick={() => talk("summarize")}><Icon d={IC.sum} />Summarize</button>}
                {!council.direct && <button type="button" onClick={() => setDebateOpen(true)}><Icon d={IC.debate} />Debate it</button>}
                {council.direct && <button type="button" onClick={() => talk("more")}><Icon d={IC.chat} />Go on</button>}
              </div>
            )}
            {plus && (
              <Popover onClose={() => setPlus(false)} className="pop plus-pop">
                {!council.direct && <ModePicker council={council} members={members} disabled={busy} onPick={(m) => { saveCouncilMode(m); setPlus(false); }} />}
                <div className="tiles">
                  <button type="button" disabled={busy} onClick={() => { setPlus(false); talk("more"); }}><Icon d={IC.chat} /><b>Keep talking</b><small>Bots react to each other</small></button>
                  <button type="button" disabled={busy} onClick={() => { setPlus(false); talk("summarize"); }}><Icon d={IC.sum} /><b>Summarize</b><small>Options and next steps</small></button>
                  {!council.direct && <button type="button" disabled={busy} onClick={() => { setPlus(false); setDebateOpen(true); }}><Icon d={IC.debate} /><b>Debate mode</b><small>Positions, clash, vote</small></button>}
                  {!council.direct && <button type="button" disabled={busy} onClick={() => { setPlus(false); talk("review"); }}><Icon d={IC.review} /><b>Review round</b><small>They critique each other</small></button>}
                  {!council.direct && <button type="button" disabled={busy} onClick={() => { setPlus(false); talk("ask"); }}><Icon d={IC.ask} /><b>Ask me questions</b><small>What you haven&apos;t considered</small></button>}
                  <button type="button" disabled={!!uploading} onClick={() => { setPlus(false); fileRef.current?.click(); }}><Icon d={IC.clip} /><b>Attach a document</b><small>PDF, photo or text</small></button>
                </div>
              </Popover>
            )}
            <input ref={fileRef} type="file" hidden accept=".pdf,.txt,.md,.csv,image/png,image/jpeg,image/webp,image/heic" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) attach(f); }} />
            {(docs.length > 0 || uploading) && (
              <div className="docchips">
                {docs.map((d) => <span key={d.id} className="docchip" title="Your bots read this document"><Icon d={IC.clip} />{d.name}<button type="button" aria-label={`Remove ${d.name}`} onClick={async () => { await sb.from("council_docs").delete().eq("id", d.id); setDocs((x) => x.filter((y) => y.id !== d.id)); }}>×</button></span>)}
                {uploading && <span className="docchip wait"><Icon d={IC.clip} />Reading {uploading}…</span>}
              </div>
            )}
            <div className="composer">
              <button type="button" className="cbtn" aria-label="Actions" aria-expanded={plus} onClick={() => setPlus((p) => !p)}><Icon d={IC.plus} /></button>
              <textarea ref={box} rows={1} maxLength={4000} value={text} placeholder={listening ? "Listening…" : council.direct ? `Message ${members[0]?.name ?? ""}` : "Message your council"} aria-label="Message"
                onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.innerWidth > 800) { e.preventDefault(); if (!busy || hostOnly) send(); } }} />
              {busy && !(hostOnly && text.trim()) ? (
                <button type="button" className="cbtn go" aria-label="Stop" onClick={send}><svg className="i" viewBox="0 0 24 24" aria-hidden><rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" /></svg></button>
              ) : text.trim() || !speech ? (
                <button type="button" className="cbtn go" aria-label="Send" disabled={!text.trim()} onClick={send}><Icon d={IC.up} /></button>
              ) : (
                <button type="button" className={"cbtn" + (listening ? " rec" : "")} aria-label={listening ? "Stop listening" : "Speak"} onClick={toggleMic}><Icon d={IC.mic} /></button>
              )}
            </div>
            <div className="underline">
              {!council.direct && <><button type="button" className="modechip" onClick={() => setPlus(true)}>{modeLabel(council.mode, botMap)} replies</button><span aria-hidden>·</span></>}
              <span>AI can be wrong. Not professional advice.</span>
            </div>
          </div>
        )}
      </main>
      {sheet?.kind === "bot" && <BotEditor key={sheet.bot?.id || "new" + (sheet.draft?.name || "")} sb={sb} bot={sheet.bot} draft={sheet.draft} count={bots.length} onClose={() => setSheet(null)}
        onDuplicate={(d) => setSheet({ kind: "bot", draft: d })}
        onSaved={(b, isNew) => { setBots((x) => isNew ? [...x, b] : x.map((y) => y.id === b.id ? b : y)); if (sheet.then) sheet.then(b.id); else setSheet(null); }}
        onDeleted={async (b) => { setSheet(null); askDeleteBots([b.id]); }}
        onChat={async (b) => { setSheet(null); await openDirect(b); }} />}
      {sheet?.kind === "advisors" && council && <AdvisorsSheet sb={sb} council={council} members={members} bots={bots} councils={councils} onClose={() => setSheet(null)}
        onBots={(ch) => setBots((x) => x.map((y) => ch.find((c) => c.id === y.id) || y))}
        onCouncil={(c) => setCouncils((x) => x.map((y) => (y.id === c.id ? c : y)))}
        onEdit={(b) => setSheet({ kind: "bot", bot: b, then: () => setSheet({ kind: "advisors" }) })}
        onChat={async (b) => { setSheet(null); await openDirect(b); }}
        onEditCouncil={() => setSheet({ kind: "council", council })}
        onNewBot={() => setSheet({ kind: "bot", then: (id) => addToCouncil(council.id, id) })} />}
      {inviteOpen && <InviteSheet onClose={() => setInviteOpen(false)} />}
      {memOpen && <MemorySheet sb={sb} council={council} onClose={() => setMemOpen(false)} onCount={setMemCount} />}
      {styleOpen && council && <StyleSheet council={council} onClose={() => setStyleOpen(false)} onPick={(st) => { setStyleOpen(false); saveStyle(st); }} />}
      {aboutOpen && <AboutMe sb={sb} onClose={() => setAboutOpen(false)} />}
      {debateOpen && council && (
        <DebateSheet initial={[...items].reverse().find((x) => x.role === "user")?.content.replace(/^Debate: /, "") || ""} bots={members.length}
          onClose={() => setDebateOpen(false)} onStart={(motion) => { setDebateOpen(false); talk("debate", motion); }} />
      )}
      {recordFor && (
        <RecordSheet sb={sb} question={recordFor.question} options={recordFor.options} councilId={council?.id || null} councilName={council?.name} onClose={() => setRecordFor(null)}
          onSaved={(d) => { setDecisions((x) => [...x, d]); setRecordFor(null); pushInfo(`Saved to your decision journal. We'll ask how it went on ${new Date(d.review_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}.`); }} />
      )}
      {reviewing && (
        <ReviewSheet sb={sb} d={reviewing} onClose={() => setReviewing(null)} onSaved={(d) => { setDecisions((x) => x.map((y) => (y.id === d.id ? d : y))); setReviewing(null); }} />
      )}
      {confirm && (
        <Overlay onClose={() => setConfirm(null)}>
          <h2>{confirm.title}</h2>
          <p className="hint" style={{ fontSize: 15, marginTop: -4 }}>{confirm.body} This can&apos;t be undone.</p>
          <div className="row"><button type="button" className="btn" autoFocus onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className="btn dangerbtn" onClick={async () => { const c = confirm; setConfirm(null); await c.run(); }}>{confirm.label}</button></div>
        </Overlay>
      )}
      {sheet?.kind === "council" && <CouncilEditor key={sheet.council?.id || "new"} sb={sb} council={sheet.council} preselect={sheet.preselect} bots={bots} onClose={() => setSheet(null)}
        onNewBot={(keep) => setSheet({ kind: "bot", then: (id) => setSheet({ kind: "council", council: sheet.council, preselect: [...keep, id] }) })}
        onSeed={async (keep) => { const nb = await seedBots(); setSheet({ kind: "council", council: sheet.council, preselect: keep.length ? keep : nb.slice(0, 5).map((b) => b.id) }); }}
        onSaved={(c, isNew) => { setCouncils((x) => isNew ? [c, ...x] : x.map((y) => y.id === c.id ? c : y)); setSheet(null); open(c.id); }}
        onCleared={(id) => { if (active === id) setItems([]); setSheet(null); }}
        onDeleted={(id) => { setSheet(null); askDeleteCouncils([id]); }} />}
    </div>
  );
}

// Short label for a council's reply mode.
function modeLabel(mode: string, botMap: Record<string, Bot>) {
  if (mode === "all") return "Everyone";
  if (mode === "auto" || !mode) return "Best fit";
  return botMap[mode] ? `Only ${botMap[mode].name}` : "Best fit";
}

function ModePicker({ council, members, disabled, onPick }: { council: Council; members: Bot[]; disabled: boolean; onPick: (m: string) => void }) {
  const mode = council.mode || "auto";
  const one = members.find((b) => b.id === mode);
  const hint = mode === "all" ? `All ${members.length} advisors answer` : one ? `Only ${one.name} answers` : "Every advisor with something useful to add answers";
  return (
    <div className="modes" role="radiogroup" aria-label="Who replies">
      <div className="mtitle">Who replies</div>
      <div className="mseg">
        {([["auto", "Best fit"], ["all", "Everyone"]] as const).map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={mode === v} className={mode === v ? "on" : ""} disabled={disabled} onClick={() => onPick(v)}>{l}</button>
        ))}
      </div>
      {members.length > 1 && <div className="onlyrow" aria-label="Only one advisor">
        {members.map((b) => (
          <button key={b.id} type="button" role="radio" aria-checked={mode === b.id} className={"onlychip" + (mode === b.id ? " on" : "")} title={`Only ${b.name}: ${b.tagline}`} disabled={disabled} onClick={() => onPick(b.id)}>
            <Av b={b} sm /><span>{b.name.split(" ")[0]}</span>
          </button>))}
      </div>}
      <small className="mhint">{hint}</small>
    </div>
  );
}

function Popover({ children, onClose, className }: { children: React.ReactNode; onClose: () => void; className: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const t = setTimeout(() => document.addEventListener("mousedown", away), 0);
    document.addEventListener("keydown", esc);
    return () => { clearTimeout(t); document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [onClose]);
  return <div ref={ref} className={className} role="menu">{children}</div>;
}

// Voice input with the browser's speech recognition (Chrome, Edge, Safari). Hidden where unsupported.
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
function useSpeech(text: string, setText: (t: string) => void) {
  const [speech, setSpeech] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Rec | null>(null); const base = useRef("");
  useEffect(() => { const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }; setSpeech(!!(w.SpeechRecognition || w.webkitSpeechRecognition)); }, []);
  const toggle = () => {
    if (listening) { rec.current?.stop(); return; }
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const C = w.SpeechRecognition || w.webkitSpeechRecognition; if (!C) return;
    const r = new C(); r.lang = navigator.language || "en-US"; r.interimResults = true; r.continuous = false;
    base.current = text ? text.trimEnd() + " " : "";
    r.onresult = (e) => { let t = ""; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; setText(base.current + t); };
    r.onend = () => setListening(false); r.onerror = () => setListening(false);
    rec.current = r; setListening(true); try { r.start(); } catch { setListening(false); }
  };
  return { speech, listening, toggle };
}

function MsgView({ m, botMap, onBot, onPrivate, onRecord, onShare }: { m: Item; botMap: Record<string, Bot>; onBot: (b: Bot) => void; onPrivate?: (b: Bot, quote: string) => void; onRecord?: (s: NonNullable<NonNullable<Msg["data"]>["summary"]>) => void; onShare?: (s: NonNullable<NonNullable<Msg["data"]>["summary"]>) => void }) {
  if (m.role === "user") return <div className="me">{m.content}</div>;
  if (m.role === "error") return <div className="err"><b>{m.head}</b> {m.content}</div>;
  if (m.role === "info") return <div className="note">{m.content}</div>;
  if (m.role === "note" && m.data?.phase) return <div className="phase"><span>{m.data.phase}</span></div>;
  if (m.role === "note" && m.data?.vote) return <VoteCard v={m.data.vote} botMap={botMap} />;
  if (m.role === "note") return m.data?.alert
    ? <div className="err"><b>Let&apos;s pause here.</b> It sounds like you may be going through something really hard, and that deserves a real person right now.<br />In Singapore: emergency <a href="tel:995"><b>995</b></a> · Samaritans of Singapore (24h) <a href="tel:1767"><b>1767</b></a> · IMH Mental Health Helpline (24h) <a href="tel:63892222"><b>6389 2222</b></a> · or text SOS on WhatsApp <b>9151 1767</b>.<br />Elsewhere: find a free, confidential line at <a href="https://findahelpline.com" target="_blank" rel="noreferrer">findahelpline.com</a>.</div>
    : <div className="note">{m.content}</div>;
  if (m.role === "host") return (
    <div className="bot host">
      <div className="hd"><Av b={MODERATOR} /><span className="nm">{MODERATOR.name}</span><span className="htag">asks you</span></div>
      <div className="tx">{m.content}</div>
      <div className="acts"><CopyBtn text={m.content} /><SpeakBtn text={m.content} voiceKey="host" /></div>
    </div>
  );
  if (m.role === "summary") { const s = m.data?.summary; if (!s) return <div className="card">{m.content}</div>; return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Summary</h3><p style={{ margin: "4px 0 0" }}>{s.summary}</p>
      {!!s.agreements?.length && <><h3>Where they agree</h3><ul>{s.agreements.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
      {!!s.disagreements?.length && <><h3>Where they disagree</h3><ul>{s.disagreements.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
      {!!s.options?.length && <><h3>Your options</h3>{s.options.map((o, i) => <div className="opt" key={i}><b>{o.title}</b>{o.bestIf && <> <span className="tag">Best if {o.bestIf}</span></>}<div className="hint">For: {o.pros.join("; ")}</div><div className="hint">Against: {o.cons.join("; ")}</div></div>)}</>}
      {!!s.nextSteps?.length && <><h3>Small next steps</h3><ul>{s.nextSteps.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
      {s.disclaimer && <p className="hint">{s.disclaimer}</p>}
      <div className="recrow">
        {onRecord && <button type="button" className="btn pri recbtn" onClick={() => onRecord(s)}><Icon d={IC.book} />Record my decision</button>}
        {onShare && <button type="button" className="btn wabtn" onClick={() => onShare(s)}><Icon d={IC.wa} />Share</button>}
      </div>
      <div className="acts"><CopyBtn text={[s.summary, ...(s.options || []).map((o) => `- ${o.title}: for ${o.pros.join("; ")}; against ${o.cons.join("; ")}`), ...(s.nextSteps || []).map((x) => `- ${x}`)].join("\n")} /></div>
    </div>); }
  const real = m.bot_id ? botMap[m.bot_id] : undefined;
  const tm = m.id ? timings.get(m.id) : undefined;
  const b = real || { name: m.bot_name || "Former bot", color: "#888" };
  return (
    <div className="bot">
      <div className="hd">{real ? <button type="button" className="avbtn nmbtn" onClick={() => onBot(real)} title={`Edit ${b.name}`}><Av b={b} /><span className="nm">{b.name}</span></button> : <><Av b={b} /><span className="nm">{b.name}</span></>}{real?.model && <span className="mtag">{modelShort(real.model)}</span>}</div>
      <div className="tx">{m.content}</div>
      <div className="acts"><CopyBtn text={m.content} /><SpeakBtn text={m.content} voiceKey={m.bot_id || m.bot_name || ""} />{real && onPrivate && <button type="button" className="ib small" title={`Ask ${b.name} privately`} aria-label={`Ask ${b.name} privately`} onClick={() => onPrivate(real, m.content)}><Icon d={IC.reply} /></button>}{tm && <small className="tm" title="How long this model took">{tm.wait != null ? `waited ${(tm.wait / 1000).toFixed(1)}s${tm.load != null || tm.pick != null ? ` (load ${((tm.load ?? 0) / 1000).toFixed(1)} · check ${((tm.pick ?? 0) / 1000).toFixed(1)})` : ""} · ` : ""}{tm.first >= 0 ? `first word ${(tm.first / 1000).toFixed(1)}s · ` : ""}done {(tm.total / 1000).toFixed(1)}s</small>}</div>
    </div>
  );
}

// Reads a reply aloud with the device's built-in voices. Each bot always gets the same voice.
let speakingKey = "";
function SpeakBtn({ text, voiceKey }: { text: string; voiceKey: string }) {
  const [on, setOn] = useState(false);
  if (typeof window !== "undefined" && !("speechSynthesis" in window)) return null;
  const speak = () => {
    const ss = window.speechSynthesis;
    if (on) { ss.cancel(); setOn(false); return; }
    ss.cancel();
    const lang = (navigator.language || "en").slice(0, 2);
    const voices = ss.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang));
    let h = 0; for (const ch of voiceKey) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const u = new SpeechSynthesisUtterance(text);
    if (voices.length) u.voice = voices[h % voices.length];
    u.pitch = 0.85 + (h % 30) / 100; u.rate = 1;
    u.onend = u.onerror = () => setOn(false);
    speakingKey = voiceKey; setOn(true); ss.speak(u);
  };
  return <button type="button" className={"ib small" + (on ? " on" : "")} aria-label={on ? "Stop reading" : "Read aloud"} title={on ? "Stop reading" : "Read aloud"} onClick={speak}><Icon d={on ? IC.stopc : IC.speak} /></button>;
}
void speakingKey;

function AboutMe({ sb, onClose }: { sb: SB; onClose: () => void }) {
  const [about, setAbout] = useState(""); const [region, setRegion] = useState("Singapore"); const [loaded, setLoaded] = useState(false); const [msg, setMsg] = useState(""); const [saving, setSaving] = useState(false);
  useEffect(() => { sb.from("profiles").select("about, region").maybeSingle().then(({ data }) => { const d = data as { about?: string; region?: string } | null; setAbout(d?.about || ""); setRegion(d?.region || "Singapore"); setLoaded(true); }); }, [sb]);
  async function save() {
    setSaving(true); setMsg("");
    const { data: { user } } = await sb.auth.getUser();
    const { error } = await sb.from("profiles").upsert({ user_id: user?.id, about: about.trim().slice(0, 1500), region: region.trim().slice(0, 60) || "Singapore", updated_at: new Date().toISOString() });
    setSaving(false); if (error) setMsg("Couldn't save: " + error.message); else onClose();
  }
  return (
    <Overlay onClose={onClose}>
      <h2>About me</h2>
      <p className="hint" style={{ marginTop: -6 }}>Optional. Every bot quietly takes this into account, so you don&apos;t have to repeat your situation. Only you and your bots see it.</p>
      <div className="f"><label htmlFor="region">Where you live</label><input type="text" id="region" maxLength={60} value={region} disabled={!loaded} onChange={(e) => setRegion(e.target.value)} placeholder="Singapore" /><div className="hint">Bots use local prices, laws and services for this place (for Singapore: SGD, CPF, HDB, MOM and so on).</div></div>
      <div className="f"><label htmlFor="aboutme">About you</label><textarea id="aboutme" aria-label="About me" maxLength={1500} rows={8} value={about} disabled={!loaded} onChange={(e) => setAbout(e.target.value)}
        placeholder={"e.g. I'm 34, live in Singapore, married with two kids (5 and 8). I work in marketing. My mum lives with us. I value family time and stability, and I'm trying to save for a home."} />
        <div className="hint">{about.length}/1500. Don&apos;t include passwords, ID numbers or anything you wouldn&apos;t tell a trusted friend.</div></div>
      {msg && <p className="errtxt">{msg}</p>}
      <div className="row"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn pri" disabled={saving || !loaded} onClick={save}>{saving ? "Saving…" : "Save"}</button></div>
    </Overlay>
  );
}

// Short label for a bot's AI model, e.g. "Claude" or "GPT". Empty for the default (Gemini).
const VENDOR_SHORT: [string, string][] = [["anthropic/", "Claude"], ["openai/", "GPT"], ["google/", "Gemini"], ["x-ai/", "Grok"], ["deepseek/", "DeepSeek"], ["meta-llama/", "Llama"], ["mistralai/", "Mistral"], ["qwen/", "Qwen"]];
const modelShort = (id?: string) => (id ? VENDOR_SHORT.find(([p]) => id.startsWith(p))?.[1] || id.split("/")[0] : "");

const STANCE_LABEL = { YES: "Yes", NO: "No", DEPENDS: "Depends" } as const;
const RATINGS = ["Regret it", "Unsure", "Okay", "Good", "Great call"];

function VoteCard({ v, botMap }: { v: Vote; botMap: Record<string, Bot> }) {
  const n = v.items.length || 1;
  const count = (s: "YES" | "NO" | "DEPENDS") => v.items.filter((x) => x.stance === s).length;
  const changed = v.items.filter((x) => x.changed);
  return (
    <div className="card vote">
      <div className="vhead"><b>{v.round === "opening" ? "Opening vote" : "Final vote"}</b><span className="hint">“{v.motion}”</span></div>
      <div className="vbar" role="img" aria-label={`Yes ${count("YES")}, depends ${count("DEPENDS")}, no ${count("NO")}`}>
        {(["YES", "DEPENDS", "NO"] as const).map((s) => count(s) > 0 && <span key={s} className={"vseg " + s.toLowerCase()} style={{ width: `${(count(s) / n) * 100}%` }}>{STANCE_LABEL[s]} {count(s)}</span>)}
      </div>
      <div className="vrows">{v.items.map((x) => { const b = botMap[x.bot_id] || { name: x.bot_name, color: "#888" }; return (
        <div key={x.bot_id} className="vrow"><Av b={b} sm /><span className="vn">{x.bot_name}</span><span className={"vs " + x.stance.toLowerCase()}>{STANCE_LABEL[x.stance]}</span><span className="vc"><i style={{ width: `${x.confidence}%` }} /></span><span className="vp">{x.confidence}%</span>{x.changed && <span className="vchg">changed</span>}</div>); })}</div>
      {v.round === "final" && <p className="hint">{changed.length ? `${changed.map((x) => x.bot_name).join(", ")} changed position during the debate.` : "Nobody changed position."}</p>}
    </div>
  );
}

function DebateSheet({ initial, bots, onClose, onStart }: { initial: string; bots: number; onClose: () => void; onStart: (motion: string) => void }) {
  const [motion, setMotion] = useState(initial);
  return (
    <Overlay onClose={onClose}>
      <h2>Debate mode</h2>
      <p className="hint" style={{ marginTop: -6, fontSize: 14 }}>Your advisors take sides and argue it out in 3 rounds: <b>opening positions</b>, a <b>clash</b> where each attacks another advisor&apos;s strongest point, and a <b>final vote</b>. Then you get a summary and the Moderator&apos;s questions.</p>
      <div className="f"><label htmlFor="motion">What should they debate?</label>
        <textarea id="motion" rows={3} maxLength={500} value={motion} onChange={(e) => setMotion(e.target.value)} placeholder="e.g. Should I take the Singapore job and move away from my parents?" autoFocus />
        <div className="hint">Phrase it as a yes/no question for the clearest vote. Uses about {bots * 3 + 2} replies and takes a minute or two.</div></div>
      <div className="row"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn pri" disabled={motion.trim().length < 5} onClick={() => onStart(motion.trim())}>Start debate</button></div>
    </Overlay>
  );
}

function RecordSheet({ sb, question, options, councilId, councilName, onClose, onSaved }: { sb: SB; question: string; options: string[]; councilId: string | null; councilName?: string; onClose: () => void; onSaved: (d: Decision) => void }) {
  const [decision, setDecision] = useState(""); const [reason, setReason] = useState(""); const [days, setDays] = useState(30); const [err, setErr] = useState(""); const [saving, setSaving] = useState(false);
  async function save(share?: boolean) {
    if (!decision.trim()) return setErr("Write what you decided.");
    // Open WhatsApp straight from the tap (phones block pop-ups opened after waiting), then save.
    if (share) shareWhatsApp(decisionShareText({ decision: decision.trim(), question, reason: reason.trim(), review_at: new Date(Date.now() + days * 864e5).toISOString().slice(0, 10) }, councilName));
    setSaving(true);
    const review_at = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
    const { data, error } = await sb.from("decisions").insert({ council_id: councilId, question: question.slice(0, 500), decision: decision.trim().slice(0, 1000), reason: reason.trim().slice(0, 1500), review_at }).select().single();
    setSaving(false); if (error || !data) return setErr("Couldn't save: " + (error?.message || "unknown error")); onSaved(data as Decision);
  }
  return (
    <Overlay onClose={onClose}>
      <h2>Record my decision</h2>
      <p className="hint" style={{ marginTop: -6 }}>About: “{question.slice(0, 140)}”</p>
      {options.length > 0 && <div className="chips" style={{ justifyContent: "flex-start", marginBottom: 10 }}>{options.map((o) => <button key={o} type="button" className="pill" onClick={() => setDecision(o)}>{o}</button>)}</div>}
      <div className="f"><label htmlFor="dec">What did you decide?</label><textarea id="dec" rows={2} maxLength={1000} value={decision} onChange={(e) => setDecision(e.target.value)} placeholder="e.g. Take the offer, but negotiate 2 trips home a year" autoFocus /></div>
      <div className="f"><label htmlFor="why">Why? (optional)</label><textarea id="why" rows={2} maxLength={1500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="The main reasons, in a sentence or two" /></div>
      <div className="f"><span className="lab">Ask me how it went in</span><div className="chips" style={{ justifyContent: "flex-start" }}>{[7, 30, 90, 180].map((n) => <button key={n} type="button" className={"pill" + (days === n ? " on" : "")} aria-pressed={days === n} onClick={() => setDays(n)}>{n < 30 ? `${n} days` : n === 30 ? "1 month" : `${n / 30} months`}</button>)}</div></div>
      {err && <p className="errtxt">{err}</p>}
      <div className="row"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn wabtn" disabled={saving} onClick={() => save(true)}><Icon d={IC.wa} />Save &amp; share</button><button type="button" className="btn pri" disabled={saving} onClick={() => save()}>{saving ? "Saving…" : "Save to journal"}</button></div>
    </Overlay>
  );
}

function ReviewSheet({ sb, d, onClose, onSaved }: { sb: SB; d: Decision; onClose: () => void; onSaved: (d: Decision) => void }) {
  const [outcome, setOutcome] = useState(d.outcome || ""); const [rating, setRating] = useState<number | null>(d.rating); const [err, setErr] = useState(""); const [saving, setSaving] = useState(false);
  async function save() {
    if (!outcome.trim()) return setErr("Write a line about how it went.");
    setSaving(true);
    const { data, error } = await sb.from("decisions").update({ outcome: outcome.trim().slice(0, 1500), rating, reviewed_at: new Date().toISOString() }).eq("id", d.id).select().single();
    setSaving(false); if (error || !data) return setErr("Couldn't save: " + (error?.message || "unknown error")); onSaved(data as Decision);
  }
  return (
    <Overlay onClose={onClose}>
      <h2>How did it go?</h2>
      <p className="hint" style={{ marginTop: -6 }}>You decided: <b>{d.decision}</b></p>
      <div className="f"><label htmlFor="out">What happened?</label><textarea id="out" rows={3} maxLength={1500} value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="e.g. Settled in well; the trips home made it work. Money is tighter than expected." autoFocus /></div>
      <div className="f"><span className="lab">How do you feel about the decision now?</span><div className="chips" style={{ justifyContent: "flex-start" }}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={"pill" + (rating === n ? " on" : "")} aria-pressed={rating === n} onClick={() => setRating(n)}>{RATINGS[n - 1]}</button>)}</div></div>
      <p className="hint">Your bots learn from this next time you ask them something.</p>
      {err && <p className="errtxt">{err}</p>}
      <div className="row"><button type="button" className="btn" onClick={onClose}>Later</button><button type="button" className="btn pri" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save"}</button></div>
    </Overlay>
  );
}

function JournalPage({ decisions, councils, today, onReview, onOpen, onDelete }: { decisions: Decision[]; councils: Council[]; today: string; onReview: (d: Decision) => void; onOpen: (id: string) => void; onDelete: (d: Decision) => void }) {
  const due = decisions.filter((d) => !d.reviewed_at && d.review_at <= today);
  const waiting = decisions.filter((d) => !d.reviewed_at && d.review_at > today);
  const done = decisions.filter((d) => d.reviewed_at).sort((a, b) => (b.reviewed_at || "").localeCompare(a.reviewed_at || ""));
  const date = (s: string) => new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const row = (d: Decision) => { const c = councils.find((x) => x.id === d.council_id); return (
    <div key={d.id} className="jrow">
      <div className="jmain"><b>{d.decision}</b><small>{d.question}{c ? ` · ${c.name}` : ""}</small>
        {d.reviewed_at ? <p className="jout">{d.outcome}{d.rating ? <span className="tag"> {RATINGS[d.rating - 1]}</span> : null}</p> : <small>{d.review_at <= today ? "Ready to review" : `Check-in on ${date(d.review_at)}`}</small>}</div>
      <div className="jbtns">
        {!d.reviewed_at && <button type="button" className={"btn" + (d.review_at <= today ? " pri" : "")} onClick={() => onReview(d)}>{d.review_at <= today ? "How did it go?" : "Update"}</button>}
        <button type="button" className="ib small wa" aria-label="Share to WhatsApp or another app" title="Share" onClick={() => shareWhatsApp(decisionShareText(d, c?.name))}><Icon d={IC.wa} /></button>
        {c && <button type="button" className="ib small" aria-label="Open council" title="Open council" onClick={() => onOpen(c.id)}><Icon d={IC.chat} /></button>}
        <button type="button" className="ib small danger" aria-label="Delete decision" onClick={() => onDelete(d)}><Icon d={IC.trash} /></button>
      </div>
    </div>); };
  return (
    <div className="gallery">
      <div className="hello" style={{ padding: "4vh 0 4px" }}><h1>Decision journal</h1><p>What you decided, and how it turned out. Your bots learn from the outcomes you record. Tap <b>Record my decision</b> under any summary to add one.</p></div>
      {!decisions.length && <p className="note">No decisions yet. Ask your council something, tap Summarize, then Record my decision.</p>}
      {due.length > 0 && <><div className="jsec">Ready to review</div>{due.map(row)}</>}
      {waiting.length > 0 && <><div className="jsec">Waiting</div>{waiting.map(row)}</>}
      {done.length > 0 && <><div className="jsec">Reviewed</div>{done.map(row)}</>}
    </div>
  );
}

function BotsPage({ bots, councils, onCreate, onChat, onEdit, onDuplicate, onDelete }: { bots: Bot[]; councils: Council[]; onCreate: () => void; onChat: (b: Bot) => void; onEdit: (b: Bot) => void; onDuplicate: (b: Bot) => void; onDelete: (ids: string[]) => void }) {
  const [selecting, setSelecting] = useState(false); const [sel, setSel] = useState<string[]>([]); const [menuFor, setMenuFor] = useState<string | null>(null); const [q, setQ] = useState("");
  const uses = (id: string) => councils.filter((c) => !c.direct && c.member_ids.includes(id)).length;
  const shown = bots.filter((b) => !q.trim() || (b.name + " " + b.tagline).toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => setSel((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  return (
    <div className="gallery">
      <div className="hello" style={{ padding: "4vh 0 4px" }}><h1>My bots</h1><p>{bots.length} advisor{bots.length === 1 ? "" : "s"}. Chat with one directly, edit, duplicate or delete them.</p></div>
      <div className="mbar">
        <input type="search" className="msearch" placeholder="Search bots" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search bots" />
        {selecting ? <>
          <button type="button" className="btn" onClick={() => setSel(sel.length === shown.length ? [] : shown.map((b) => b.id))}>{sel.length === shown.length && shown.length ? "Select none" : "Select all"}</button>
          <button type="button" className="btn dangerbtn" disabled={!sel.length} onClick={() => { onDelete(sel); setSel([]); setSelecting(false); }}>Delete {sel.length || ""}</button>
          <button type="button" className="btn" onClick={() => { setSelecting(false); setSel([]); }}>Done</button>
        </> : bots.length > 0 && <button type="button" className="btn" onClick={() => setSelecting(true)}>Select</button>}
      </div>
      <div className="gcards">
        {!selecting && <button type="button" className="gcard add" onClick={onCreate}><span className="plusbig">+</span><b>Create a bot</b><small>Describe who you want and the AI fills it in</small></button>}
        {shown.map((b) => (
          <div key={b.id} className={"gcard" + (selecting ? " selectable" : "") + (sel.includes(b.id) ? " picked" : "")} style={{ ["--bc" as string]: b.color }} onClick={selecting ? () => toggle(b.id) : undefined}>
            {selecting && <input type="checkbox" className="gcheck" checked={sel.includes(b.id)} onChange={() => toggle(b.id)} onClick={(e) => e.stopPropagation()} aria-label={`Select ${b.name}`} />}
            {!selecting && <button type="button" className="gdots" aria-label={`Options for ${b.name}`} onClick={() => setMenuFor(menuFor === b.id ? null : b.id)}><Icon d={IC.dots} /></button>}
            {menuFor === b.id && (
              <Popover onClose={() => setMenuFor(null)} className="pop card-pop">
                <button type="button" onClick={() => { setMenuFor(null); onEdit(b); }}><Icon d={IC.edit} />Edit</button>
                <button type="button" onClick={() => { setMenuFor(null); onDuplicate(b); }}><Icon d={IC.copy} />Duplicate</button>
                <button type="button" className="danger" onClick={() => { setMenuFor(null); onDelete([b.id]); }}><Icon d={IC.trash} />Delete</button>
              </Popover>
            )}
            <Av b={b} lg />
            <b>{b.name}</b><small>{b.tagline}</small>
            <span className="uses">{uses(b.id) ? `In ${uses(b.id)} council${uses(b.id) === 1 ? "" : "s"}` : "Not in a council"}{b.model ? ` · ${modelShort(b.model)}` : ""}</span>
            {!selecting && <div className="gbtns"><button type="button" className="btn pri" onClick={() => onChat(b)}>Chat</button><button type="button" className="btn" onClick={() => onEdit(b)}>Edit</button><button type="button" className="btn icon danger" aria-label={`Delete ${b.name}`} title="Delete" onClick={() => onDelete([b.id])}><Icon d={IC.trash} /></button></div>}
          </div>
        ))}
      </div>
      {!shown.length && bots.length > 0 && <p className="note">No bots match “{q}”.</p>}
    </div>
  );
}

function CouncilsPage({ councils, botMap, onOpen, onNew, onEdit, onDelete }: { councils: Council[]; botMap: Record<string, Bot>; onOpen: (id: string) => void; onNew: () => void; onEdit: (c: Council) => void; onDelete: (ids: string[]) => void }) {
  const [sel, setSel] = useState<string[]>([]);
  const toggle = (id: string) => setSel((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const when = (c: Council) => { const d = c.last_message_at ? new Date(c.last_message_at) : null; return d ? d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""; };
  return (
    <div className="gallery">
      <div className="hello" style={{ padding: "4vh 0 4px" }}><h1>My councils</h1><p>Open, edit or delete your councils and 1:1 chats. Tick several to delete them together.</p></div>
      <div className="mbar">
        <button type="button" className="btn pri" onClick={onNew}>New council</button>
        <span style={{ flex: 1 }} />
        {councils.length > 0 && <button type="button" className="btn" onClick={() => setSel(sel.length === councils.length ? [] : councils.map((c) => c.id))}>{sel.length === councils.length ? "Select none" : "Select all"}</button>}
        <button type="button" className="btn dangerbtn" disabled={!sel.length} onClick={() => { onDelete(sel); setSel([]); }}>Delete {sel.length || ""}</button>
      </div>
      <div className="clist">
        {councils.map((c) => { const ms = c.member_ids.map((id) => botMap[id]).filter(Boolean); return (
          <div key={c.id} className={"crow" + (sel.includes(c.id) ? " picked" : "")}>
            <input type="checkbox" checked={sel.includes(c.id)} onChange={() => toggle(c.id)} aria-label={`Select ${c.name}`} />
            <button type="button" className="cmain" onClick={() => onOpen(c.id)}>
              <span className="stk">{ms.slice(0, 4).map((b) => <Av key={b.id} b={b} sm />)}</span>
              <span className="cinfo"><b>{c.name}</b><small>{c.direct ? "1:1 chat" : `${ms.length} advisor${ms.length === 1 ? "" : "s"}`}{when(c) && ` · ${when(c)}`}</small></span>
            </button>
            {!c.direct && <button type="button" className="ib small" aria-label={`Edit ${c.name}`} onClick={() => onEdit(c)}><Icon d={IC.edit} /></button>}
            <button type="button" className="ib small danger" aria-label={`Delete ${c.name}`} onClick={() => onDelete([c.id])}><Icon d={IC.trash} /></button>
          </div>); })}
        {!councils.length && <p className="note">No councils yet.</p>}
      </div>
    </div>
  );
}

function CopyBtn({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="ib small" aria-label={done ? "Copied" : "Copy"} title={done ? "Copied" : "Copy"}
      onClick={() => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }, () => {})}>
      <Icon d={done ? IC.check : IC.copy} />
    </button>
  );
}

type SB = ReturnType<typeof supabaseBrowser>;
function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, [onClose]);
  return <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}><div className="sheet" role="dialog" aria-modal="true">{children}</div></div>;
}
function Confirm({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  return <button type="button" className="btn danger left" onClick={() => armed ? onConfirm() : setArmed(true)}>{armed ? "Press again to confirm" : label}</button>;
}

function BotEditor({ sb, bot, draft, count, onClose, onSaved, onDeleted, onChat, onDuplicate }: { sb: SB; bot?: Bot; draft?: Partial<Bot>; count: number; onClose: () => void; onSaved: (b: Bot, isNew: boolean) => void; onDeleted: (b: Bot) => void; onChat: (b: Bot) => void; onDuplicate: (d: Partial<Bot>) => void }) {
  const src = bot || draft;
  const [f, setF] = useState({ name: src?.name || "", tagline: src?.tagline || "", persona: src?.persona || "", color: src?.color || COLORS[count % COLORS.length], style: (src?.style || "balanced") as Style, tier: (src?.tier || "default") as Tier, avatar: src?.avatar || "", model: src?.model || "" });
  const [models, setModels] = useState<ModelsInfo | null>(null);
  useEffect(() => { loadModels().then(setModels); }, []);
  const [fitNote, setFitNote] = useState("");
  const [err, setErr] = useState(""); const [saving, setSaving] = useState(false); const [writing, setWriting] = useState(false);
  const [about, setAbout] = useState(""); const [drafting, setDrafting] = useState(false);
  async function createFromDescription() {
    if (about.trim().length < 4) return setErr("Describe who you want in a few words.");
    setDrafting(true); setErr("");
    try {
      const res = await fetch("/api/assist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "bot", description: about }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.bot) setErr(j.message || "Couldn't create it. Try again.");
      else {
        const m = models?.enabled ? modelForFit(j.bot.fit, models.picks) : "";
        setF((x) => ({ ...x, name: j.bot.name, tagline: j.bot.tagline, persona: j.bot.persona, style: j.bot.style, avatar: j.bot.avatar || x.avatar, model: m }));
        setFitNote(models?.enabled && j.bot.fit ? (m ? `Matched to ${FITS[j.bot.fit as Fit].label}: ${FITS[j.bot.fit as Fit].why}.` : `Uses Gemini: ${FITS.gemini.why}.`) : "");
      }
    } catch { setErr("Connection lost. Try again."); }
    setDrafting(false);
  }
  async function writeWithAI() {
    if (!f.name.trim()) return setErr("Give the bot a name first, then add a few notes about them (optional).");
    setWriting(true); setErr("");
    try {
      const res = await fetch("/api/assist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "persona", name: f.name, notes: [f.tagline, f.persona].filter(Boolean).join("\n") }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setErr(j.message || "Couldn't write it. Try again.");
      else setF((x) => ({ ...x, tagline: j.tagline || x.tagline, persona: j.persona || x.persona }));
    } catch { setErr("Connection lost. Try again."); }
    setWriting(false);
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  async function save() {
    if (!f.name.trim()) return setErr("Give the bot a name."); if (!f.persona.trim()) return setErr("Describe the bot's personality.");
    setSaving(true);
    const row = { ...f, name: f.name.trim(), tagline: f.tagline.trim(), persona: f.persona.trim(), avatar: f.avatar.slice(0, 8), model: f.model.slice(0, 120) };
    const q = bot ? sb.from("bots").update(row).eq("id", bot.id).select().single() : sb.from("bots").insert(row).select().single();
    const { data, error } = await q; setSaving(false);
    if (error || !data) return setErr("Couldn't save: " + (error?.message || "unknown error"));
    onSaved(data as Bot, !bot);
  }
  return (
    <Overlay onClose={onClose}>
      <h2>{bot ? `Edit ${bot.name}` : draft ? "Duplicate bot" : "Create a bot"}</h2>
      {!bot && !draft && (
        <div className="describe">
          <label htmlFor="about">Describe who you want</label>
          <textarea id="about" rows={3} maxLength={2000} autoFocus value={about} onChange={(e) => setAbout(e.target.value)}
            placeholder="e.g. Someone who went through a divorce with two kids and came out okay. Warm, practical, a bit funny." />
          <div className="brow"><span className="hint">The AI fills in the name, tagline and personality below. Edit anything after.</span>
            <button type="button" className="btn pri" style={{ marginLeft: "auto" }} disabled={drafting || about.trim().length < 4} onClick={createFromDescription}>{drafting ? "Creating…" : f.persona ? "Try again" : "Fill in with AI"}</button></div>
        </div>
      )}
      {!bot && !draft && <div className="f"><label htmlFor="tp">Or start from a template</label><select id="tp" defaultValue="" onChange={(e) => { const t = TEMPLATES[+e.target.value]; if (t) setF({ ...f, name: t.name, tagline: t.tagline, persona: t.persona, style: t.style, color: t.color }); }}><option value="">Blank bot</option>{TEMPLATES.map((t, i) => <option key={i} value={i}>{t.name}: {t.tagline}</option>)}</select></div>}
      <div className="f"><label htmlFor="bn">Name</label><input type="text" id="bn" maxLength={30} value={f.name} onChange={set("name")} placeholder="e.g. Grandma Rosa" autoFocus={!!bot || !!draft} /></div>
      <div className="f"><label htmlFor="bt">Tagline</label><input type="text" id="bt" maxLength={60} value={f.tagline} onChange={set("tagline")} placeholder="One line about who they are" /></div>
      <div className="f"><div className="lrow"><label htmlFor="bp">Personality and instructions</label><button type="button" className="pill" disabled={writing} onClick={writeWithAI}>{writing ? "Writing…" : bot ? "Rewrite with AI" : "Write it with AI"}</button></div><textarea id="bp" maxLength={2000} value={f.persona} onChange={set("persona")} placeholder="Jot a few notes (e.g. 'my blunt aunt who ran a bakery, hates debt') and press Write it with AI, or write the full personality yourself." /><div className="hint">Describe them like a person. The bot follows this closely.</div></div>
      <div className="f"><span className="lab">Avatar</span>
        <div className="avpick">
          <Av b={{ name: f.name || "?", color: f.color, avatar: f.avatar }} lg />
          <div className="emojis">
            <button type="button" className={"emo-o" + (!f.avatar ? " on" : "")} onClick={() => setF({ ...f, avatar: "" })} title="Use the first letter">{(f.name || "A")[0].toUpperCase()}</button>
            {EMOJIS.map((e) => <button key={e} type="button" className={"emo-o" + (f.avatar === e ? " on" : "")} aria-label={"Avatar " + e} onClick={() => setF({ ...f, avatar: e })}>{e}</button>)}
          </div>
        </div>
      </div>
      <div className="f"><span className="lab">Colour</span><div className="sw">{COLORS.map((c) => <button key={c} type="button" style={{ background: c }} aria-label={"Colour " + c} aria-pressed={c === f.color} onClick={() => setF({ ...f, color: c })} />)}</div></div>
      <div className="f two">
        <div><label htmlFor="bs">Reply length</label><select id="bs" value={f.style} onChange={set("style")}><option value="brief">Brief</option><option value="balanced">Balanced</option><option value="detailed">Detailed</option></select></div>
        <div><label htmlFor="bm">Thinking</label><select id="bm" value="quick" onChange={set("tier")} disabled={!!f.model}><option value="quick">Fast</option></select>{f.model && <div className="hint">Set by the chosen model.</div>}</div>
      </div>
      <div className="f"><label htmlFor="bmodel">AI model</label>
        <select id="bmodel" value={f.model} onChange={(e) => { set("model")(e); setFitNote(""); }} disabled={!models}>
          <option value="">Default: Gemini ({models?.defaultName || "app default"})</option>
          {f.model && models && !models.models.some((m) => m.id === f.model) && <option value={f.model}>{f.model} (not on the approved list: falls back to default)</option>}
          {byVendor(models?.models || []).map(([v, ms]) => (
            <optgroup key={v} label={v}>{ms.map((m) => <option key={m.id} value={m.id}>{m.name} · {priceLabel(m)}</option>)}</optgroup>
          ))}
        </select>
        {fitNote && <div className="hint fitwhy">{fitNote} You can change it.</div>}
        <div className="hint">{!models ? "Loading models…" : !models.enabled ? "Only the default is available. To offer Claude, GPT, Grok, DeepSeek and others, the app owner adds an OpenRouter key (see DEPLOY.md)." : models.error ? models.error : "Mixing models in one council gives more genuinely different opinions. Prices are per 1M output tokens."}</div>
      </div>
      {err && <p className="errtxt">{err}</p>}
      <div className="row">
        {bot && <><button type="button" className="btn danger left" onClick={() => onDeleted(bot)}>Delete</button><button type="button" className="btn left" onClick={() => onChat(bot)}>Chat 1:1</button><button type="button" className="btn left" onClick={() => onDuplicate({ ...f, name: (f.name + " copy").slice(0, 30) })}>Duplicate</button></>}
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn pri" disabled={saving} onClick={save}>{bot ? "Save" : "Create bot"}</button>
      </div>
    </Overlay>
  );
}

function CouncilEditor({ sb, council, preselect, bots, onClose, onNewBot, onSeed, onSaved, onCleared, onDeleted }: { sb: SB; council?: Council; preselect?: string[]; bots: Bot[]; onClose: () => void; onNewBot: (keep: string[]) => void; onSeed: (keep: string[]) => void; onSaved: (c: Council, isNew: boolean) => void; onCleared: (id: string) => void; onDeleted: (id: string) => void }) {
  const [name, setName] = useState(council?.name || ""); const [purpose, setPurpose] = useState(council?.purpose || "");
  const [picked, setPicked] = useState<string[]>(preselect || council?.member_ids || []);
  const [host, setHost] = useState(council?.host !== false);
  const [err, setErr] = useState(""); const [saving, setSaving] = useState(false);
  async function save() {
    if (!name.trim()) return setErr("Give the council a name."); if (!picked.length) return setErr("Pick at least one bot.");
    setSaving(true);
    const row = { name: name.trim(), purpose: purpose.trim(), member_ids: picked, host, direct: !!(council?.direct && picked.length === 1), ...(council ? {} : { mode: defaultMode(picked.length) }) };
    const q = council ? sb.from("councils").update(row).eq("id", council.id).select().single() : sb.from("councils").insert(row).select().single();
    const { data, error } = await q; setSaving(false);
    if (error || !data) return setErr("Couldn't save: " + (error?.message || "unknown error"));
    onSaved(data as Council, !council);
  }
  return (
    <Overlay onClose={onClose}>
      <h2>{council ? "Edit council" : "New council"}</h2>
      <div className="f"><label htmlFor="cn">Name</label><input type="text" id="cn" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Career council" autoFocus /></div>
      <div className="f"><label htmlFor="cp">What is it for? (optional)</label><input type="text" id="cp" maxLength={200} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="e.g. Deciding my next career move" /><div className="hint">Every bot in this council sees this.</div></div>
      <div className="f"><span className="lab">Who sits on this council</span>
        {bots.length ? <div className="picks">{bots.map((b) => <label key={b.id} className="pick"><input type="checkbox" checked={picked.includes(b.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, b.id] : picked.filter((x) => x !== b.id))} /><Av b={b} sm />{b.name}</label>)}</div> : <p className="hint">You don&apos;t have any bots yet.</p>}
        <div className="row" style={{ justifyContent: "flex-start" }}>
          {!bots.length && <button type="button" className="btn" onClick={() => onSeed(picked)}>Add the 7 starter bots</button>}
          <button type="button" className="btn" onClick={() => onNewBot(picked)}>+ Create a new bot</button>
        </div>
      </div>
      {!council?.direct && <label className="toggle"><input type="checkbox" checked={host} onChange={(e) => setHost(e.target.checked)} /><span><b>Moderator asks me questions</b><small>After the advisors reply, a Moderator asks you 1–3 sharp questions to push your thinking. Uses 1 extra reply per round.</small></span></label>}
      {picked.length > BIG_COUNCIL && <p className="bignote">Big council ({picked.length} bots). Keep <b>Best fit replies</b> (the default) so only bots with something useful to add answer. With Everyone, each message uses {picked.length} replies. 3–5 bots usually works best.</p>}
      {err && <p className="errtxt">{err}</p>}
      <div className="row">
        {council && <button type="button" className="btn danger left" onClick={() => onDeleted(council.id)}>Delete council</button>}
        {council && <Confirm label="Clear chat" onConfirm={async () => { await sb.from("messages").delete().eq("council_id", council.id); onCleared(council.id); }} />}
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn pri" disabled={saving} onClick={save}>{council ? "Save" : "Create council"}</button>
      </div>
    </Overlay>
  );
}

// Manage a council's advisors in place: one-tap model presets, per-bot model, order, remove, add.
function AdvisorsSheet({ sb, council, members, bots, councils, onClose, onBots, onCouncil, onEdit, onChat, onNewBot, onEditCouncil }: {
  sb: SB; council: Council; members: Bot[]; bots: Bot[]; councils: Council[]; onClose: () => void;
  onBots: (changed: Bot[]) => void; onCouncil: (c: Council) => void; onEdit: (b: Bot) => void; onChat: (b: Bot) => void; onNewBot: () => void; onEditCouncil: () => void;
}) {
  const [models, setModels] = useState<ModelsInfo | null>(null);
  const [busy, setBusy] = useState(""); const [err, setErr] = useState("");
  useEffect(() => { loadModels().then(setModels); }, []);
  const byId = Object.fromEntries((models?.models || []).map((m) => [m.id, m]));
  const shared = members.filter((b) => councils.some((c) => c.id !== council.id && !c.direct && c.member_ids.includes(b.id)));
  const plans = PRESETS.map((p) => ({ ...p, plan: presetPlan(p.id, members, models || {}) }));
  const cost = (plan: Record<string, string>) => { const ms = Object.values(plan); return ms.length ? ms.reduce((s, m) => s + replyCost(byId[m]), 0) / ms.length : 0; };
  const fmt = (usd: number) => (usd < 0.001 ? "under US$0.001" : `≈ US$${usd.toFixed(usd < 0.01 ? 3 : 2)}`);
  const same = (plan: Record<string, string>) => members.every((b) => (plan[b.id] || "") === (b.model || ""));
  // When two presets give the same models (small model lists), tick just one: Balanced first.
  const onId = ["balanced", "budget", "quality"].find((id) => { const p = plans.find((x) => x.id === id); return p && same(p.plan); });

  async function setModel(list: { id: string; model: string }[]) {
    setErr("");
    const changed: Bot[] = [];
    for (const { id, model } of list) {
      const b = members.find((x) => x.id === id); if (!b || (b.model || "") === model) continue;
      const { data, error } = await sb.from("bots").update({ model: model || null }).eq("id", id).select().single();
      if (error || !data) { setErr("Couldn't save: " + (error?.message || "unknown error")); break; }
      changed.push(data as Bot);
    }
    if (changed.length) onBots(changed);
  }
  async function applyPreset(id: string, plan: Record<string, string>) {
    setBusy(id); await setModel(Object.entries(plan).map(([bid, model]) => ({ id: bid, model }))); setBusy("");
  }
  async function saveMembers(next: string[]) {
    setErr("");
    const { data, error } = await sb.from("councils").update({ member_ids: next }).eq("id", council.id).select().single();
    if (error || !data) return setErr("Couldn't save: " + (error?.message || "unknown error"));
    onCouncil(data as Council);
  }
  const ids = council.member_ids.filter((id) => members.some((b) => b.id === id));
  const move = (i: number) => { const n = [...ids]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; saveMembers(n); };
  const others = bots.filter((b) => !ids.includes(b.id));

  return (
    <Overlay onClose={onClose}>
      <div className="advhead"><h2>Advisors</h2><button type="button" className="linkbtn" onClick={onEditCouncil}>Edit council</button></div>
      {models?.enabled && members.length > 0 && <>
        <div className="lab">AI models for this council</div>
        <div className="presets">
          {plans.map((p) => { const on = p.id === onId; return (
            <button key={p.id} type="button" className={"preset" + (on ? " on" : "")} aria-pressed={on} disabled={!!busy} onClick={() => applyPreset(p.id, p.plan)}>
              <b>{p.label}{on && " ✓"}</b><small>{p.blurb}</small><span className="pcost">{busy === p.id ? "Applying…" : `${fmt(cost(p.plan))} per reply`}</span>
            </button>); })}
        </div>
        {shared.length > 0 && <p className="hint">{shared.map((b) => b.name).join(", ")} {shared.length === 1 ? "is" : "are"} also in other councils; model changes apply there too.</p>}
      </>}
      <div className="lab" style={{ marginTop: 14 }}>In this council ({ids.length}) · speaking order</div>
      <div className="advlist">
        {ids.map((id, i) => { const b = members.find((x) => x.id === id)!; return (
          <div key={id} className="adv">
            <button type="button" className="avbtn" title={`Edit ${b.name}`} onClick={() => onEdit(b)}><Av b={b} /></button>
            <div className="advmain">
              <b>{b.name}</b><small>{b.tagline}</small>
              {models?.enabled ? (
                <select aria-label={`AI model for ${b.name}`} value={b.model || ""} onChange={(e) => setModel([{ id: b.id, model: e.target.value }])}>
                  <option value="">Gemini (default)</option>
                  {b.model && !byId[b.model] && <option value={b.model}>{b.model} (not on the approved list)</option>}
                  {byVendor(models.models).map(([v, ms]) => <optgroup key={v} label={v}>{ms.map((m) => <option key={m.id} value={m.id}>{m.name} · {priceLabel(m)}</option>)}</optgroup>)}
                </select>
              ) : <small className="tag">{b.model ? modelShort(b.model) : "Gemini"}</small>}
            </div>
            <div className="advbtns">
              <button type="button" className="ib small" aria-label={`Move ${b.name} up`} title="Speak earlier" disabled={i === 0} onClick={() => move(i)}><Icon d={IC.up} /></button>
              <button type="button" className="ib small" aria-label={`Chat 1:1 with ${b.name}`} title="Chat 1:1" onClick={() => onChat(b)}><Icon d={IC.chat} /></button>
              <button type="button" className="ib small danger" aria-label={`Remove ${b.name} from this council`} title="Remove from council" disabled={ids.length <= 1} onClick={() => saveMembers(ids.filter((x) => x !== id))}><Icon d={IC.minus} /></button>
            </div>
          </div>); })}
      </div>
      <div className="lab" style={{ marginTop: 14 }}>Add an advisor</div>
      <div className="chips" style={{ justifyContent: "flex-start" }}>
        {others.map((b) => <button key={b.id} type="button" className="pill addpill" onClick={() => saveMembers([...ids, b.id])}><Av b={b} sm />{b.name}</button>)}
        <button type="button" className="pill" onClick={onNewBot}>+ Create a new bot</button>
      </div>
      {ids.length > BIG_COUNCIL && <p className="bignote">{ids.length} advisors. Keep Best fit replies so only bots with something to add answer.</p>}
      {err && <p className="errtxt">{err}</p>}
      <div className="row"><button type="button" className="btn pri" onClick={onClose}>Done</button></div>
    </Overlay>
  );
}

// ---------- Memory: facts every bot knows about you, typed in or imported from another AI ----------
const IMPORT_PROMPT = "List everything you remember about me from our past conversations and your saved memory: personal details, family, work, where I live, money situation, health goals, plans, values, preferences and how I like answers. Write one fact per line as a plain bullet list. Leave out passwords, ID numbers and account details.";
const AI_SOURCES = [
  { id: "chatgpt", label: "ChatGPT", url: "https://chatgpt.com/", tip: "Or: Settings → Personalization → Manage memories, and copy them." },
  { id: "claude", label: "Claude", url: "https://claude.ai/new", tip: "Works best in a chat inside the project you use most." },
  { id: "gemini", label: "Gemini", url: "https://gemini.google.com/app", tip: "Or: Settings → Saved info, and copy it." },
  { id: "other", label: "Other / notes", url: "", tip: "Paste any notes about yourself; the app splits them into facts." },
];

function MemorySheet({ sb, council, onClose, onCount }: { sb: SB; council: Council | null; onClose: () => void; onCount: (n: number) => void }) {
  const [mems, setMems] = useState<Memory[] | null>(null);
  const [text, setText] = useState(""); const [scope, setScope] = useState<"all" | "council">("all");
  const [tab, setTab] = useState<"list" | "import">("list");
  const [src, setSrc] = useState(AI_SOURCES[0].id); const [pasted, setPasted] = useState("");
  const [found, setFound] = useState<{ fact: string; on: boolean }[] | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [copied, setCopied] = useState(false);
  useEffect(() => { sb.from("memories").select("*").order("created_at").then(({ data }) => setMems((data as Memory[]) || [])); }, [sb]);
  useEffect(() => { if (mems) onCount(mems.length); }, [mems, onCount]);
  const shown = (mems || []).filter((m) => !m.council_id || m.council_id === council?.id);
  const others = (mems || []).length - shown.length;

  async function add(contents: string[], cid: string | null) {
    const rows = contents.map((c) => c.trim().slice(0, 500)).filter(Boolean).map((content) => ({ content, council_id: cid }));
    if (!rows.length) return true;
    const { data, error } = await sb.from("memories").insert(rows).select();
    if (error) { setErr("Couldn't save: " + error.message); return false; }
    setMems((x) => [...(x || []), ...((data as Memory[]) || [])]); return true;
  }
  async function remove(id: string) {
    const { error } = await sb.from("memories").delete().eq("id", id);
    if (error) return setErr("Couldn't delete: " + error.message);
    setMems((x) => (x || []).filter((m) => m.id !== id));
  }
  async function readImport() {
    setErr(""); setBusy(true); setFound(null);
    try {
      const res = await fetch("/api/assist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "memory_import", text: pasted }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(j.facts)) setErr(j.message || "Couldn't read that. Try again.");
      else if (!j.facts.length) setErr("No new facts found in that text (or they're all saved already).");
      else setFound(j.facts.map((fact: string) => ({ fact, on: true })));
    } catch { setErr("Connection lost. Try again."); }
    setBusy(false);
  }
  const source = AI_SOURCES.find((s) => s.id === src)!;
  return (
    <Overlay onClose={onClose}>
      <h2>Memory</h2>
      <p className="hint" style={{ marginTop: -6 }}>Facts every bot knows about you, so you don&apos;t have to repeat yourself. Private to you; delete any time.</p>
      <div className="segs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "list"} className={tab === "list" ? "on" : ""} onClick={() => setTab("list")}>My memories{mems ? ` (${mems.length})` : ""}</button>
        <button type="button" role="tab" aria-selected={tab === "import"} className={tab === "import" ? "on" : ""} onClick={() => setTab("import")}>Import from another AI</button>
      </div>
      {tab === "list" ? <>
        <div className="f">
          <textarea rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. I have two kids, aged 4 and 7. I prefer short, direct answers." aria-label="New memory" />
          <div className="row" style={{ justifyContent: "flex-start", marginTop: 6 }}>
            {council && !council.direct && <select className="pill" value={scope} onChange={(e) => setScope(e.target.value as "all" | "council")} aria-label="Who knows this"><option value="all">All councils</option><option value="council">Only {council.name.slice(0, 24)}</option></select>}
            <button type="button" className="btn pri" disabled={!text.trim()} onClick={async () => { if (await add([text], scope === "council" && council ? council.id : null)) setText(""); }}>Remember</button>
          </div>
        </div>
        {!mems ? <p className="hint">Loading…</p> : !shown.length ? <p className="note">Nothing saved yet. Add a fact above, or import what ChatGPT, Claude or Gemini already know about you.</p> : (
          <ul className="memlist">{shown.map((m) => (
            <li key={m.id}><span>{m.content}{m.council_id && <small className="tag"> this council</small>}</span>
              <button type="button" className="ib small danger" aria-label="Forget this" title="Forget" onClick={() => remove(m.id)}><Icon d={IC.trash} /></button></li>))}</ul>
        )}
        {others > 0 && <p className="hint">{others} more saved for other councils only.</p>}
      </> : <>
        <div className="f"><span className="lab">1. Pick the AI that knows you</span>
          <div className="chips" style={{ justifyContent: "flex-start" }}>{AI_SOURCES.map((s) => <button key={s.id} type="button" className={"pill" + (src === s.id ? " on" : "")} aria-pressed={src === s.id} onClick={() => setSrc(s.id)}>{s.label}</button>)}</div></div>
        {source.url && <div className="f"><span className="lab">2. Ask it this, then copy its answer</span>
          <div className="promptbox">{IMPORT_PROMPT}</div>
          <div className="row" style={{ justifyContent: "flex-start", marginTop: 6 }}>
            <button type="button" className="btn" onClick={async () => { try { await navigator.clipboard.writeText(IMPORT_PROMPT); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ } }}>{copied ? "Copied" : "Copy prompt"}</button>
            <a className="btn" href={source.url} target="_blank" rel="noopener noreferrer">Open {source.label}</a>
          </div>
          <div className="hint">{source.tip}</div></div>}
        <div className="f"><label htmlFor="memin">{source.url ? "3. Paste the answer here" : "2. Paste your notes here"}</label>
          <textarea id="memin" rows={5} maxLength={20000} value={pasted} onChange={(e) => { setPasted(e.target.value); setFound(null); }} placeholder="- Lives in Singapore with spouse and daughter (6)&#10;- Works in tech sales, wants a steadier job&#10;- Prefers practical, short advice" /></div>
        {!found && <div className="row"><button type="button" className="btn pri" disabled={busy || pasted.trim().length < 10} onClick={readImport}>{busy ? "Reading…" : "Find facts"}</button></div>}
        {found && <>
          <div className="lab">Keep which? ({found.filter((x) => x.on).length} of {found.length})</div>
          <ul className="memlist pick">{found.map((x, k) => (
            <li key={k}><label><input type="checkbox" checked={x.on} onChange={(e) => setFound(found.map((y, j) => (j === k ? { ...y, on: e.target.checked } : y)))} /><span>{x.fact}</span></label></li>))}</ul>
          <div className="row">
            <button type="button" className="btn" onClick={() => setFound(null)}>Back</button>
            <button type="button" className="btn pri" disabled={busy || !found.some((x) => x.on)} onClick={async () => { setBusy(true); if (await add(found.filter((x) => x.on).map((x) => x.fact), null)) { setFound(null); setPasted(""); setTab("list"); } setBusy(false); }}>Save {found.filter((x) => x.on).length} memories</button>
          </div>
        </>}
      </>}
      {err && <p className="errtxt">{err}</p>}
      <div className="row"><button type="button" className="btn" onClick={onClose}>Done</button></div>
    </Overlay>
  );
}

// ---------- Discussion style per council ----------
function StyleSheet({ council, onClose, onPick }: { council: Council; onClose: () => void; onPick: (s: DiscussionStyle) => void }) {
  const cur = DISCUSSION_STYLES.some((x) => x.id === council.style) ? council.style! : "open";
  return (
    <Overlay onClose={onClose}>
      <h2>Discussion style</h2>
      <p className="hint" style={{ marginTop: -6 }}>How the advisors in <b>{council.name}</b> talk to you. Change it any time, even mid-chat.</p>
      <div className="stylelist">{DISCUSSION_STYLES.map((s) => (
        <button key={s.id} type="button" className={"stylecard" + (cur === s.id ? " on" : "")} aria-pressed={cur === s.id} onClick={() => onPick(s.id)}>
          <span className="semo" aria-hidden>{s.emoji}</span><span><b>{s.label}{cur === s.id && " ✓"}</b><small>{s.blurb}</small></span>
        </button>))}</div>
      <div className="row"><button type="button" className="btn" onClick={onClose}>Close</button></div>
    </Overlay>
  );
}

// ---------- Share to WhatsApp ----------
// Opens the phone's share sheet so the person picks the app (WhatsApp, WhatsApp Business, Telegram...) and then the chat.
// Where the browser has no share sheet (most desktops), falls back to WhatsApp's own link, which asks for the chat.
function shareWhatsApp(text: string) {
  const t = text.slice(0, 3000);
  const nav = navigator as Navigator & { share?: (d: { text?: string; title?: string; url?: string }) => Promise<void> };
  if (typeof nav.share === "function") { nav.share({ text: t }).catch(() => { /* cancelled */ }); return; }
  window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank", "noopener,noreferrer");
}
function summaryShareText(council: string, question: string, s: NonNullable<NonNullable<Msg["data"]>["summary"]>) {
  return [
    `*${council}* · Life Council`,
    question ? `❓ ${question}` : "",
    `📝 ${s.summary}`,
    s.options?.length ? "\n*Options*\n" + s.options.map((o) => `• *${o.title}*${o.bestIf ? ` (best if ${o.bestIf})` : ""}`).join("\n") : "",
    s.nextSteps?.length ? "\n*Next steps*\n" + s.nextSteps.map((x, k) => `${k + 1}. ${x}`).join("\n") : "",
  ].filter(Boolean).join("\n");
}
function decisionShareText(d: { decision: string; question: string; reason?: string; review_at?: string }, council?: string) {
  return [
    `✅ *My decision:* ${d.decision}`,
    d.question ? `❓ ${d.question}` : "",
    d.reason ? `💭 Why: ${d.reason}` : "",
    d.review_at ? `📅 Check-in: ${new Date(d.review_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : "",
    council ? `— thought through with my ${/council/i.test(council) ? council : council + " council"} on Life Council` : "— via Life Council",
  ].filter(Boolean).join("\n");
}

// ---------- Share the app: a link friends open on iPhone or Android to install it ----------
function InviteSheet({ onClose }: { onClose: () => void }) {
  const link = (typeof window !== "undefined" ? window.location.origin : "https://life-council.vercel.app") + "/install";
  const [copied, setCopied] = useState(false);
  const msg = `Try Life Council: make your own council of AI advisors and talk through life decisions.\nInstall it on iPhone or Android: ${link}`;
  return (
    <Overlay onClose={onClose}>
      <h2>Share the app</h2>
      <p className="hint" style={{ marginTop: -6 }}>Send this link. It shows friends how to install Life Council on iPhone (Safari → Add to Home Screen) or Android, then sign in.</p>
      <div className="linkbox"><span>{link}</span></div>
      <div className="row" style={{ justifyContent: "flex-start" }}>
        <button type="button" className="btn wabtn" onClick={() => shareWhatsApp(msg)}><Icon d={IC.share} />Share link</button>
        <button type="button" className="btn" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ } }}>{copied ? "Copied" : "Copy link"}</button>
        <a className="btn" href="/install" target="_blank" rel="noopener">Open page</a>
      </div>
      <p className="hint">Friends sign in with Google or an email link. If you set an invite list (ALLOWED_EMAILS), add their email there first.</p>
      <div className="row"><button type="button" className="btn pri" onClick={onClose}>Done</button></div>
    </Overlay>
  );
}
