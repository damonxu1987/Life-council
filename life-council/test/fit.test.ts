import { describe, expect, it } from "vitest";
import { balanceFits, guessFit, pickModels, swapUnofferedModels } from "../src/lib/fit";
import { cleanDraft } from "../src/lib/council";
import { PACKS } from "../src/lib/packs";

describe("guessFit", () => {
  it("matches behaviour to a model family", () => {
    expect(guessFit({ name: "Skeptic", persona: "You are a constructive devil's advocate." })).toBe("grok");
    expect(guessFit({ name: "Budget Hawk", persona: "You break decisions into monthly numbers." })).toBe("deepseek");
    expect(guessFit({ name: "Empath", persona: "You notice feelings." })).toBe("claude");
    expect(guessFit({ name: "Coach", persona: "You turn goals into tiny daily steps." })).toBe("gpt");
    expect(guessFit({ name: "Career Strategist", persona: "Long-term career value" })).toBe("gpt"); // "career" is not "care"
  });
});

describe("balanceFits", () => {
  it("keeps exactly one Gemini bot in a council", () => {
    const none = balanceFits([{ name: "A", fit: "claude" as const }, { name: "B", fit: "claude" as const }, { name: "Logistics Pro", persona: "visas and housing", fit: "gpt" as const }]);
    expect(none.filter((b) => b.fit === "gemini")).toHaveLength(1); expect(new Set(none.map((b) => b.fit)).size).toBe(3);
    const many = balanceFits([{ name: "A", fit: "gemini" as const }, { name: "Skeptic", persona: "devil's advocate", fit: "gemini" as const }]);
    expect(many.map((b) => b.fit)).toEqual(["gemini", "grok"]);
  });
  it("a single bot keeps its suggestion", () => {
    expect(balanceFits([{ name: "X", fit: "gemini" as const }])[0].fit).toBe("gemini");
  });
  it("AI drafts are balanced by cleanDraft", () => {
    const d = cleanDraft({ name: "c", purpose: "p", bots: [{ name: "A", tagline: "", persona: "money", style: "brief" }, { name: "B", tagline: "", persona: "feelings", style: "brief", fit: "claude" }] });
    expect(d.bots.filter((b) => b.fit === "gemini")).toHaveLength(1);
    expect(d.bots.every((b) => b.fit)).toBe(true);
  });
  it("every pack mixes in an Asian-perspective voice, and no pack has more than 5 bots", () => {
    for (const p of PACKS) { expect(p.bots.length).toBeLessThanOrEqual(5); expect(p.bots.some((b) => /Asian|Singapore|parents|family|elders|grandparent/i.test(b.persona + b.tagline)), p.id).toBe(true); }
  });
  it("every pack has exactly one Gemini bot", () => {
    for (const p of PACKS) expect(p.bots.filter((b) => b.fit === "gemini")).toHaveLength(1);
  });
});

describe("pickModels", () => {
  const ms = [
    { id: "anthropic/claude-opus-9", completionPerM: 75, created: 9 },
    { id: "anthropic/claude-sonnet-9", completionPerM: 15, created: 8 },
    { id: "anthropic/claude-haiku-9", completionPerM: 5, created: 7 },
    { id: "openai/gpt-9-pro", completionPerM: 4, created: 9 },
    { id: "openai/gpt-9-mini", completionPerM: 2, created: 8 },
    { id: "openai/gpt-9-codex-mini", completionPerM: 2, created: 10 },
    { id: "x-ai/grok-9-fast", completionPerM: 0.5, created: 5 },
    { id: "deepseek/deepseek-r9", completionPerM: 2, created: 9 },
    { id: "deepseek/deepseek-chat-v9", completionPerM: 1, created: 8 },
    { id: "deepseek/deepseek-chat-v9:free", completionPerM: 0, created: 10 },
  ];
  it("picks a cost-efficient model per family, never a flagship, reasoning, coding or free one", () => {
    expect(pickModels(ms)).toEqual({ claude: "anthropic/claude-haiku-9", gpt: "openai/gpt-9-mini", grok: "x-ai/grok-9-fast", deepseek: "deepseek/deepseek-chat-v9" });
  });
  it("falls back to the cheapest when nothing is under the cap", () => {
    expect(pickModels(ms.slice(0, 2)).claude).toBe("anthropic/claude-sonnet-9");
  });
});

describe("pickModels variants", () => {
  it("never picks :batch or other variant ids", () => {
    const ms = [
      { id: "anthropic/claude-sonnet-9:batch", completionPerM: 3, created: 9 },
      { id: "anthropic/claude-haiku-9", completionPerM: 5, created: 7 },
      { id: "x-ai/grok-9:batch", completionPerM: 5, created: 9 },
      { id: "x-ai/grok-9-fast", completionPerM: 0.5, created: 5 },
    ];
    expect(pickModels(ms)).toEqual({ claude: "anthropic/claude-haiku-9", grok: "x-ai/grok-9-fast" });
  });
});

import { assignFits, pickPremium, presetPlan } from "../src/lib/fit";
describe("presets", () => {
  const bots = [
    { id: "a", name: "Logistics Pro", persona: "visas, housing, school admin" },
    { id: "b", name: "Skeptic", persona: "You look for red flags and risk." },
    { id: "c", name: "Coach", persona: "Tiny daily steps and a plan." },
    { id: "d", name: "Budget Hawk", persona: "Monthly numbers and costs." },
  ];
  const p = {
    picks: { claude: "anthropic/haiku", gpt: "openai/mini", grok: "x-ai/fast", deepseek: "deepseek/chat" },
    cheap: { claude: "anthropic/haiku", gpt: "openai/nano-ish", grok: "x-ai/fast", deepseek: "deepseek/chat" },
    best: { claude: "anthropic/sonnet", gpt: "openai/gpt", grok: "x-ai/grok", deepseek: "deepseek/chat" },
  };
  it("balanced: matched to profile, one Gemini, every company different", () => {
    expect(presetPlan("balanced", bots, p)).toEqual({ a: "", b: "anthropic/haiku", c: "openai/mini", d: "deepseek/chat" });
  });
  it("quality: stronger model per company, still distinct", () => {
    expect(presetPlan("quality", bots, p)).toEqual({ a: "", b: "anthropic/sonnet", c: "openai/gpt", d: "deepseek/chat" });
  });
  it("budget: cheapest per company, still distinct", () => {
    const r = presetPlan("budget", bots, p);
    const vendors = Object.values(r).map((m) => m.split("/")[0]);
    expect(new Set(vendors).size).toBe(4); expect(r.a).toBe("");
  });
  it("two critics never share a company", () => {
    const f = assignFits([{ name: "Skeptic", persona: "risk and red flags" }, { name: "Critic", persona: "critic of risk" }, { name: "Local", persona: "local rules" }]);
    expect(new Set(f).size).toBe(3); expect(f.filter((x) => x === "gemini")).toHaveLength(1);
  });
  it("only repeats a company when bots outnumber companies", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ name: "Bot" + i }));
    const f = assignFits(six);
    expect(f.filter((x) => x === "gemini")).toHaveLength(1);
    expect(Math.max(...["claude", "gpt", "grok", "deepseek"].map((x) => f.filter((y) => y === x).length))).toBe(2);
  });
  it("pickPremium takes the dearest non-flagship Claude", () => {
    expect(pickPremium([{ id: "anthropic/claude-opus-9", completionPerM: 50 }, { id: "anthropic/claude-sonnet-9", completionPerM: 10 }, { id: "anthropic/claude-sonnet-9:batch", completionPerM: 5 }, { id: "anthropic/claude-haiku-9", completionPerM: 5 }])).toBe("anthropic/claude-sonnet-9");
  });
});

describe("swapUnofferedModels", () => {
  it("moves a bot on a model that's not offered to its company's offered model, or Gemini", () => {
    const bots = [{ model: "anthropic/claude-opus-9" }, { model: "anthropic/claude-haiku-4" }, { model: "qwen/qwen-slow" }, { model: null }, { model: "x-ai/grok-slow" }];
    swapUnofferedModels(bots, new Set(["anthropic/claude-haiku-4", "x-ai/grok-fast"]), { claude: "anthropic/claude-haiku-4", grok: "x-ai/grok-fast" });
    expect(bots.map((b) => b.model)).toEqual(["anthropic/claude-haiku-4", "anthropic/claude-haiku-4", null, null, "x-ai/grok-fast"]);
  });
});
