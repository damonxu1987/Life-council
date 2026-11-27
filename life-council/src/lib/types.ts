export type Style = "brief" | "balanced" | "detailed";
export type Tier = "quick" | "default" | "complex";
export interface Bot { id: string; name: string; tagline: string; persona: string; color: string; style: Style; tier: Tier; avatar?: string; model?: string; created_at?: string }
export interface Council { id: string; name: string; purpose: string; member_ids: string[]; mode: string; direct: boolean; host?: boolean; created_at?: string; last_message_at?: string }
export interface Summary { summary: string; agreements: string[]; disagreements: string[]; options: { title: string; pros: string[]; cons: string[]; bestIf: string }[]; nextSteps: string[]; disclaimer: string }
export interface Msg { id?: number; role: "user" | "bot" | "summary" | "note" | "host"; bot_id?: string | null; bot_name?: string | null; content: string; data?: { alert?: boolean; summary?: Summary } | null; created_at?: string }
// Events streamed from /api/chat to the browser, one JSON object per line.
export type ChatEvent =
  | { t: "msg"; msg: Msg }
  | { t: "start"; botId: string; name: string }
  | { t: "delta"; text: string }
  | { t: "end"; msg: Msg }
  | { t: "error"; code: string; message: string };
export interface BotDraft { name: string; tagline: string; persona: string; style: Style; avatar?: string }
export interface CouncilDraft { name: string; purpose: string; bots: BotDraft[] }
