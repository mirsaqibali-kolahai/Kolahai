import { canTrack } from "@/lib/consent";
import type { VerifiedPayment } from "@/lib/payments";

export const META_PIXEL_ID = "1912894723168057";

const PRODUCTION_HOSTS = ["kolahai.com", "www.kolahai.com", "kolahai.lovable.app"];
const MARKETING_PARAMETERS = new Set(["fbclid", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id"]);
const CHECKOUT_PARAMETERS = new Set(["kind", "qty"]);

interface PixelQueue {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: PixelQueue;
  loaded: boolean;
  version: string;
}

declare global { interface Window { fbq?: PixelQueue; _fbq?: PixelQueue } }

function hasOnlySafeParameters(search: string, extra: Set<string> = new Set()): boolean {
  if (!search) return true;
  for (const key of new URLSearchParams(search).keys()) {
    if (!MARKETING_PARAMETERS.has(key) && !extra.has(key)) return false;
  }
  return true;
}

function productionPage(host: string, hash: string): boolean {
  return PRODUCTION_HOSTS.includes(host) && !hash;
}

/** Page views stay on public pages. Campaign tags are allowed; personal or unknown URL data is not. */
export function canTrackMetaPage(host: string, pathname: string, search: string, hash: string): boolean {
  return productionPage(host, hash)
    && ["/", "/water-quality"].includes(pathname)
    && hasOnlySafeParameters(search);
}

/** Conversion events may run at checkout or payment recovery, never on staff, sign-in or personal-profile pages. */
export function canTrackMetaEvent(host: string, pathname: string, search: string, hash: string): boolean {
  if (!productionPage(host, hash)) return false;
  if (pathname === "/order") return hasOnlySafeParameters(search, CHECKOUT_PARAMETERS);
  if (pathname === "/orders") return hasOnlySafeParameters(search);
  return false;
}

/** The only Pixel installer. Calls happen after consent, in an effect or a customer event handler. */
export function initializePixel(): PixelQueue {
  if (window.fbq) return window.fbq;
  const fbq = ((...args: unknown[]) => {
    if (fbq.callMethod) fbq.callMethod.apply(fbq, args);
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
  fbq("init", META_PIXEL_ID, {}, { agent: "lovable" });
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  script.dataset["metaPixel"] = META_PIXEL_ID;
  document.head.appendChild(script);
  return fbq;
}

async function trackEvent(name: "InitiateCheckout" | "Purchase", eventId: string, value: number): Promise<boolean> {
  try {
    if (!canTrackMetaEvent(window.location.hostname, window.location.pathname, window.location.search, window.location.hash)) return false;
    if (!(await canTrack("advertising"))) return false;
    const fbq = initializePixel();
    fbq("consent", "grant");
    // Value and currency only: no name, phone, address, email, order number or account identifier.
    fbq("track", name, { value, currency: "INR" }, { eventID: eventId });
    return true;
  } catch {
    // Measurement must never interrupt ordering or payment recovery.
    return false;
  }
}

/** A valid, priced order review is the checkout start; it is not reported as a purchase. */
export async function trackMetaCheckout(value: number): Promise<boolean> {
  return trackEvent("InitiateCheckout", `checkout-${crypto.randomUUID()}`, value);
}

/** The order id gives browser and any future server report one stable deduplication key. */
export function metaPurchaseEventId(orderId: string): string {
  return `purchase-${orderId}`;
}

/** Payment values come from the server's saved, Razorpay-verified order, never a browser-supplied total. */
const sentPurchases = new Set<string>();
const pendingPurchases = new Set<string>();

export async function trackMetaPurchase(payment: VerifiedPayment): Promise<boolean> {
  const eventId = metaPurchaseEventId(payment.orderId);
  const storageKey = `kolahai.meta.${eventId}`;
  try {
    if (sentPurchases.has(eventId) || pendingPurchases.has(eventId) || sessionStorage.getItem(storageKey) === "sent") return false;
  } catch { /* In-memory deduplication still works when storage is unavailable. */ }
  pendingPurchases.add(eventId);
  const sent = await trackEvent("Purchase", eventId, payment.value);
  pendingPurchases.delete(eventId);
  if (sent) {
    sentPurchases.add(eventId);
    try { sessionStorage.setItem(storageKey, "sent"); } catch { /* Optional browser storage. */ }
  }
  return sent;
}
