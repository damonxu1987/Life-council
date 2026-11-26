// Who may use the app, and how much.
export function isAllowed(email: string | null | undefined): boolean {
  const list = (process.env.ALLOWED_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return true;
  return !!email && list.includes(email.toLowerCase());
}
export const dailyLimit = () => Math.max(1, Number(process.env.DAILY_REPLY_LIMIT) || 150);
