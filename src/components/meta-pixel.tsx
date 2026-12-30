import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { canTrack, needsAnswer, onConsentChange, readChoice, saveChoices, type Choice, type Purpose } from "@/lib/consent";
import { canTrackMetaPage, initializePixel } from "@/lib/meta-events";

const PURPOSES: Purpose[] = ["analytics", "advertising"];
const NOTICE_VERSION = "2026-12-30-meta-v2";
const OPEN_SETTINGS_EVENT = "kolahai:open-cookie-settings";

/** Footer link that opens the cookie choices; the panel itself is rendered once by MetaPixel. */
export function CookieSettingsLink({ className = "underline underline-offset-4" }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT))}>
      Cookie settings
    </button>
  );
}

/** Keep a local receipt of the notice and choices shown; permission itself is read only through consent.ts. */
function recordNotice(choices: Partial<Record<Purpose, Choice>>, surface: "banner" | "settings") {
  try {
    localStorage.setItem("kolahai.consent-notice", JSON.stringify({ version: NOTICE_VERSION, at: Date.now(), surface, choices, privacy: "/privacy" }));
  } catch { /* Consent still applies for this tab when storage is unavailable. */ }
}

export function MetaPixel() {
  const location = useLocation();
  const [bannerNeeded, setBannerNeeded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [advertising, setAdvertising] = useState(false);
  const [privacySignal, setPrivacySignal] = useState(false);
  const lastPage = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      const [needed, allowed] = await Promise.all([needsAnswer(PURPOSES), canTrack("advertising")]);
      if (!active) return;
      setBannerNeeded(needed);
      setAnalytics(readChoice("analytics") === "granted");
      setAdvertising(readChoice("advertising") === "granted");
      setPrivacySignal((navigator as unknown as { globalPrivacyControl?: boolean }).globalPrivacyControl === true);
      const allowedPage = canTrackMetaPage(window.location.hostname, window.location.pathname, window.location.search, window.location.hash);
      if (!allowedPage || !allowed) {
        window.fbq?.("consent", "revoke");
        lastPage.current = null;
        return;
      }
      const fbq = initializePixel();
      fbq("consent", "grant");
      if (lastPage.current !== location.pathname) {
        fbq("track", "PageView");
        lastPage.current = location.pathname;
      }
    };
    const unsubscribe = onConsentChange(() => void sync());
    void sync();
    return () => { active = false; unsubscribe(); };
  }, [location.href, location.pathname]);

  function persist(choices: Partial<Record<Purpose, Choice>>, surface: "banner" | "settings") {
    saveChoices(choices);
    recordNotice(choices, surface);
    setBannerNeeded(false);
    setSettingsOpen(false);
  }

  function openSettings() {
    setAnalytics(readChoice("analytics") === "granted");
    setAdvertising(readChoice("advertising") === "granted");
    setPrivacySignal((navigator as unknown as { globalPrivacyControl?: boolean }).globalPrivacyControl === true);
    setSettingsOpen(true);
  }

  useEffect(() => {
    window.addEventListener(OPEN_SETTINGS_EVENT, openSettings);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, openSettings);
  }, []);

  if (!bannerNeeded && !settingsOpen) return null;

  return (
    <section aria-label="Cookie preferences" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-lg rounded-2xl border bg-background p-4 shadow-lg">
      {settingsOpen ? (
        <div>
          <h2 className="font-display text-lg font-bold">Cookie settings</h2>
          {privacySignal ? <p className="mt-2 text-sm">Your browser's privacy signal applies, so optional tracking stays off.</p> : null}
          <div className="mt-3 grid gap-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <div><p className="text-sm font-semibold">Necessary</p><p className="text-xs text-muted-foreground">Required for the site, sign-in and ordering.</p></div>
              <span className="text-xs font-medium">Always on</span>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <Label htmlFor="analytics-consent">Analytics, provided by Lovable</Label>
              <Switch id="analytics-consent" checked={analytics} disabled={privacySignal} onCheckedChange={(checked) => setAnalytics(checked)} />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <Label htmlFor="advertising-consent">Advertising, provided by Meta</Label>
              <Switch id="advertising-consent" checked={advertising} disabled={privacySignal} onCheckedChange={(checked) => setAdvertising(checked)} />
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Read how visits and advertising events are used in our <Link to="/privacy" className="underline">privacy policy</Link>.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button variant="ghost" onClick={() => setSettingsOpen(false)}>Back</Button>
            <Button disabled={privacySignal} onClick={() => persist({ analytics: analytics ? "granted" : "denied", advertising: advertising ? "granted" : "denied" }, "settings")}>Save choices</Button>
          </div>
        </div>
      ) : (
        <div>
          <p className="text-sm">We count visits without identifying you. If you accept, we also measure clicks and allow advertising cookies to measure checkout starts and completed online payments. You can still order if you decline. This helps us improve the site and measure our advertising.</p>
          <p className="mt-2 text-xs text-muted-foreground">See our <Link to="/privacy" className="underline">privacy policy</Link>.</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={() => persist({ analytics: "denied", advertising: "denied" }, "banner")}>Decline</Button>
            <Button variant="outline" onClick={() => persist({ analytics: "granted", advertising: "granted" }, "banner")}>Accept all</Button>
            <Button variant="ghost" onClick={openSettings}>Cookie settings</Button>
          </div>
        </div>
      )}
    </section>
  );
}
