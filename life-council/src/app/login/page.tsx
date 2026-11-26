"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function Login() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [err, setErr] = useState("");
  const google = process.env.NEXT_PUBLIC_GOOGLE_AUTH === "1";
  const linkError = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("error") === "link";
  const redirectTo = () => `${window.location.origin}/auth/callback`;

  async function sendLink(e: React.FormEvent) {
    e.preventDefault(); if (!email.trim()) return;
    setState("sending"); setErr("");
    const { error } = await supabaseBrowser().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo() } });
    if (error) { setState("error"); setErr(error.message); } else setState("sent");
  }
  async function withGoogle() {
    await supabaseBrowser().auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
  }

  return (
    <main className="login">
      <div className="loginCard">
        <h1>Life Council</h1>
        <p className="mut">Create your own advisor bots, seat them together, and talk things through.</p>
        {state === "sent" ? (
          <div className="okbox"><b>Check your email.</b> We sent a sign-in link to {email}. Open it on this device.</div>
        ) : (
          <form onSubmit={sendLink}>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <button className="btn pri wide" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Email me a sign-in link"}</button>
          </form>
        )}
        {google && state !== "sent" && <><div className="or">or</div><button className="btn wide" onClick={withGoogle}>Continue with Google</button></>}
        {(state === "error" || linkError) && <p className="errtxt">{err || "That sign-in link has expired or was already used. Ask for a new one."}</p>}
        <p className="fine">A thinking aid, not professional advice.</p>
      </div>
    </main>
  );
}
