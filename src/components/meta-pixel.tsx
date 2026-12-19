import { useEffect, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export const META_PIXEL_ID = "1912894723168057";

// Keep personal account, checkout, staff and callback URLs out of advertising tracking.
export function canTrackMetaPage(host: string, pathname: string, search: string, hash: string): boolean {
  return ["kolahai.com", "www.kolahai.com", "kolahai.lovable.app"].includes(host)
    && ["/", "/water-quality"].includes(pathname) && !search && !hash;
}

interface PixelQueue {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: PixelQueue;
  loaded: boolean;
  version: string;
}

declare global { interface Window { fbq?: PixelQueue; _fbq?: PixelQueue } }

function initializePixel(): PixelQueue {
  if (window.fbq) return window.fbq;
  const fbq = ((...args: unknown[]) => {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  }) as PixelQueue;
  fbq.queue = [];
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  window.fbq = fbq;
  window._fbq = fbq;
  // No automatic form matching or automatic event collection.
  fbq("set", "autoConfig", false, META_PIXEL_ID);
  fbq("init", META_PIXEL_ID);
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  return fbq;
}

export function MetaPixel() {
  const location = useLocation();
  const [eligible, setEligible] = useState(false);
  const [consent, setConsent] = useState<"unset" | "allow" | "decline">("unset");
  const lastPage = useRef<string | null>(null);

  useEffect(() => {
    const allowedPage = canTrackMetaPage(window.location.hostname, window.location.pathname, window.location.search, window.location.hash);
    setEligible(allowedPage);
    if (!allowedPage || consent !== "allow") {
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
  }, [location.href, location.pathname, consent]);

  if (!eligible) return null;
  if (consent !== "unset") return (
    <button className="fixed bottom-2 left-2 z-50 rounded-lg bg-background px-3 py-2 text-xs shadow-sm" onClick={() => setConsent("unset")}>
      Advertising preferences
    </button>
  );
  return (
    <section aria-label="Advertising preferences" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-lg rounded-2xl border bg-background p-4 shadow-lg">
      <p className="text-sm">Allow Meta advertising cookies to measure visits to our public pages? You can still order if you decline.</p>
      <div className="mt-3 flex gap-3">
        <Button variant="outline" onClick={() => setConsent("decline")}>Decline</Button>
        <Button onClick={() => setConsent("allow")}>Allow advertising cookies</Button>
      </div>
    </section>
  );
}