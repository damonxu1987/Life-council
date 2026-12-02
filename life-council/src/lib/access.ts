// Who may use the app, and how much.
export function isAllowed(email: string | null | undefined): boolean {
  const list = (process.env.ALLOWED_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return true;
  return !!email && list.includes(email.toLowerCase());
}
// No limit unless DAILY_REPLY_LIMIT is a positive number, which then caps each person's replies per rolling 24 hours.
export const dailyLimit = () => { const n = Number(process.env.DAILY_REPLY_LIMIT); return n > 0 ? n : Infinity; };
