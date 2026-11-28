import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// The email link and Google sign-in both land here with a one-time code (or an error).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => NextResponse.redirect(new URL("/login?" + q, url.origin));

  // Google or Supabase reported a problem (for example the person cancelled on Google's screen).
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (oauthError) {
    if (url.searchParams.get("error_code") === "otp_expired" || /email link/i.test(oauthError)) return back("error=link");
    const msg = /access_denied|cancel/i.test(oauthError) ? "Google sign-in was cancelled." : `Sign-in failed: ${oauthError.slice(0, 160)}`;
    return back("error=oauth&msg=" + encodeURIComponent(msg));
  }

  const code = url.searchParams.get("code");
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/", url.origin));
    return back("error=oauth&msg=" + encodeURIComponent("Sign-in couldn't be completed. Please try again."));
  }
  return back("error=link");
}
