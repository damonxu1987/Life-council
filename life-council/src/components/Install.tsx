"use client";
// Registers the service worker and offers "Install app" (Android/desktop) or Add to Home Screen steps (iPhone/iPad).
import { useEffect, useState } from "react";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export function useInstall() {
  const [evt, setEvt] = useState<PromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    const ua = navigator.userAgent;
    setIos(/iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1));
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as PromptEvent); };
    const onInstalled = () => { setInstalled(true); setEvt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  const install = async () => { if (!evt) return; await evt.prompt(); const r = await evt.userChoice; if (r.outcome === "accepted") setInstalled(true); setEvt(null); };
  return { canPrompt: !!evt && !installed, showIosHelp: ios && !installed, installed, install };
}

export default function InstallButton({ compact }: { compact?: boolean }) {
  const { canPrompt, showIosHelp, install } = useInstall();
  const [help, setHelp] = useState(false);
  if (!canPrompt && !showIosHelp) return null;
  return (
    <>
      <button type="button" className={compact ? "instbtn compact" : "instbtn"} onClick={() => (canPrompt ? install() : setHelp(true))}>
        <svg className="i" viewBox="0 0 24 24" aria-hidden><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>Install app
      </button>
      {help && (
        <div className="overlay" onClick={(e) => e.target === e.currentTarget && setHelp(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="ih">
            <h2 id="ih">Add Life Council to your Home Screen</h2>
            <ol className="steps">
              <li>Open this page in <b>Safari</b>.</li>
              <li>Tap the <b>Share</b> button <svg className="i" viewBox="0 0 24 24" aria-label="Share icon"><path d="M12 15V3M8 7l4-4 4 4M5 11v9h14v-9" /></svg> at the bottom (or top on iPad).</li>
              <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
            </ol>
            <p className="hint">Life Council then opens full-screen from its own icon, like any other app.</p>
            <div className="row"><button type="button" className="btn pri" onClick={() => setHelp(false)}>Got it</button></div>
          </div>
        </div>
      )}
    </>
  );
}
