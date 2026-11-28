// Public page to send friends: how to install Life Council on iPhone/iPad and Android. No sign-in needed.
import type { Metadata } from "next";
import InstallButton from "@/components/Install";

export const metadata: Metadata = {
  title: "Install Life Council",
  description: "Your own council of AI advisors. Install it on iPhone or Android in a few taps.",
};

const ShareIcon = () => <svg className="i" viewBox="0 0 24 24" aria-label="Share icon"><path d="M12 15V3M8 7l4-4 4 4M5 11v9h14v-9" /></svg>;

export default function InstallPage() {
  return (
    <main className="installpage">
      <img src="/icons/icon-192.png" alt="" width={72} height={72} className="ilogo" />
      <h1>Life Council</h1>
      <p className="lead">Your own council of AI advisors to talk through life decisions. Free to try, installs like an app; no App Store needed.</p>

      <section className="icard">
        <h2>iPhone or iPad</h2>
        <ol className="steps">
          <li>Open this page in <b>Safari</b> (not Chrome or the WhatsApp browser: tap <b>⋯</b> → <b>Open in Safari</b> if needed).</li>
          <li>Tap the <b>Share</b> button <ShareIcon /> at the bottom of the screen (top right on iPad).</li>
          <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
          <li>Open <b>Life Council</b> from your Home Screen and sign in with Google or your email.</li>
        </ol>
      </section>

      <section className="icard">
        <h2>Android</h2>
        <ol className="steps">
          <li>Open this page in <b>Chrome</b>.</li>
          <li>Tap <b>Install app</b> below, or Chrome&apos;s <b>⋮</b> menu → <b>Install app</b> (or <b>Add to Home screen</b>).</li>
          <li>Open <b>Life Council</b> from your apps and sign in.</li>
        </ol>
        <InstallButton />
      </section>

      <a className="btn pri big" href="/">Open Life Council</a>
      <p className="hint">On a computer, just use it in the browser, or install it from the address bar in Chrome or Edge.</p>
    </main>
  );
}
