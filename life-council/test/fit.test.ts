import { describe, expect, it } from "vitest";
import { balanceFits, guessFit, pickModels } from "../src/lib/fit";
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
    expect(none.filter((b) => b.fit === "gemini").map((b) => b.name)).toEqual(["Logistics Pro"]);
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

import { pickPremium, presetPlan } from "../src/lib/fit";
describe("presets", () => {
  const bots = [
    { id: "a", name: "Logistics Pro", persona: "visas, housing, school admin" },
    { id: "b", name: "Skeptic", persona: "You look for red flags and risk." },
    { id: "c", name: "Coach", persona: "Tiny daily steps and a plan." },
    { id: "d", name: "Budget Hawk", persona: "Monthly numbers and costs." },
  ];
  const p = { picks: { claude: "anthropic/haiku", gpt: "openai/mini", grok: "x-ai/fast", deepseek: "deepseek/chat" }, cheap: { grok: "x-ai/fast", deepseek: "deepseek/chat" }, premium: "anthropic/sonnet" };
  it("balanced: one Gemini, the rest matched", () => {
    expect(presetPlan("balanced", bots, p)).toEqual({ a: "", b: "anthropic/haiku", c: "openai/mini", d: "deepseek/chat" });
  });
  it("budget: only Gemini, DeepSeek and Grok", () => {
    const r = presetPlan("budget", bots, p);
    expect(r.a).toBe(""); expect(Object.values(r).every((m) => ["", "x-ai/fast", "deepseek/chat"].includes(m))).toBe(true);
  });
  it("quality: upgrades exactly one key bot", () => {
    const r = presetPlan("quality", bots, p);
    expect(Object.values(r).filter((m) => m === "anthropic/sonnet")).toHaveLength(1); expect(r.b).toBe("anthropic/sonnet");
  });
  it("pickPremium takes the dearest non-flagship Claude", () => {
    expect(pickPremium([{ id: "anthropic/claude-opus-9", completionPerM: 50 }, { id: "anthropic/claude-sonnet-9", completionPerM: 10 }, { id: "anthropic/claude-sonnet-9:batch", completionPerM: 5 }, { id: "anthropic/claude-haiku-9", completionPerM: 5 }])).toBe("anthropic/claude-sonnet-9");
  });
});
