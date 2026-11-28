"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import InstallButton from "@/components/Install";

const GoogleLogo = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

export default function Login() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error" | "google">("idle");
  const [err, setErr] = useState("");
  const google = process.env.NEXT_PUBLIC_GOOGLE_AUTH === "1";
  const redirectTo = () => `${window.location.origin}/auth/callback`;

  // Errors handed back by /auth/callback (expired email link, cancelled or failed Google sign-in).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const e = q.get("error");
    if (e === "link") { setState("error"); setErr("That sign-in link has expired or was already used. Ask for a new one."); }
    else if (e === "oauth") { setState("error"); setErr(q.get("msg") || "Google sign-in didn't finish. Please try again."); }
  }, []);

  async function sendLink(e: React.FormEvent) {
    e.preventDefault(); if (!email.trim()) return;
    setState("sending"); setErr("");
    const { error } = await supabaseBrowser().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo() } });
    if (error) { setState("error"); setErr(error.message); } else setState("sent");
  }
  async function withGoogle() {
    setState("google"); setErr("");
    const { error } = await supabaseBrowser().auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo(), queryParams: { prompt: "select_account" } } });
    if (error) { setState("error"); setErr(error.message); }
  }

  return (
    <main className="login">
      <div className="loginCard">
        <h1>Life Council</h1>
        <p className="mut">Create your own advisor bots, seat them together, and talk things through.</p>
        {state === "sent" ? (
          <div className="okbox"><b>Check your email.</b> We sent a sign-in link to {email}. Open it on this device.</div>
        ) : (
          <>
            {google && (
              <>
                <button type="button" className="btn wide gbtn" onClick={withGoogle} disabled={state === "google"}>
                  <GoogleLogo />{state === "google" ? "Opening Google…" : "Continue with Google"}
                </button>
                <div className="or">or use your email</div>
              </>
            )}
            <form onSubmit={sendLink}>
              <label htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              <button className={"btn wide" + (google ? "" : " pri")} disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Email me a sign-in link"}</button>
            </form>
          </>
        )}
        {state === "error" && err && <p className="errtxt" role="alert">{err}</p>}
        <InstallButton compact />
        <p className="fine">A thinking aid, not professional advice.</p>
      </div>
    </main>
  );
}
