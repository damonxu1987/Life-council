export type Style = "brief" | "balanced" | "detailed";
export type Tier = "quick" | "default" | "complex";
export interface Bot { id: string; name: string; tagline: string; persona: string; color: string; style: Style; tier: Tier; avatar?: string; model?: string; created_at?: string }
export interface Council { id: string; name: string; purpose: string; member_ids: string[]; mode: string; direct: boolean; host?: boolean; created_at?: string; last_message_at?: string; style?: DiscussionStyle }
export interface Summary { summary: string; agreements: string[]; disagreements: string[]; options: { title: string; pros: string[]; cons: string[]; bestIf: string }[]; nextSteps: string[]; disclaimer: string }
export interface Msg { id?: number; role: "user" | "bot" | "summary" | "note" | "host"; bot_id?: string | null; bot_name?: string | null; content: string; data?: { alert?: boolean; summary?: Summary; phase?: string; vote?: Vote } | null; created_at?: string }
// Events streamed from /api/chat to the browser, one JSON object per line.
export type ChatEvent =
  | { t: "msg"; msg: Msg }
  | { t: "start"; botId: string; name: string }
  | { t: "delta"; text: string }
  // ms: how long this bot's model took (to its first word, and in total), before any waiting to be shown in order.
  | { t: "end"; msg: Msg; ms?: { first: number; total: number } }
  | { t: "timing"; load?: number; pick?: number } // server-side milliseconds before replies could show: data loading, safety check
  | { t: "error"; code: string; message: string };
export interface BotDraft { name: string; tagline: string; persona: string; style: Style; avatar?: string; fit?: import("./fit").Fit }
export interface CouncilDraft { name: string; purpose: string; bots: BotDraft[] }
export type Stance = "YES" | "NO" | "DEPENDS";
export interface Vote { round: "opening" | "final"; motion: string; items: { bot_id: string; bot_name: string; stance: Stance; confidence: number; changed?: boolean }[] }
export interface Doc { id: string; name: string; content?: string; created_at?: string }
export interface Decision { id: string; council_id: string | null; question: string; decision: string; reason: string; review_at: string; outcome: string; rating: number | null; reviewed_at: string | null; created_at?: string }

// A fact about the user the bots should remember (typed in, or imported from another AI's memory).
export interface Memory { id: string; council_id: string | null; content: string; created_at: string }
export type DiscussionStyle = "open" | "challenge" | "support" | "brainstorm" | "socratic" | "quick" | "plan";
