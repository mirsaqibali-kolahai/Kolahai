/// <reference types="google.maps" />

declare global {
  interface Window {
    __kolahaiMapsReady?: () => void;
    gm_authFailure?: () => void;
  }
}

let pending: Promise<typeof google.maps> | null = null;
let rejected = false;
const failureListeners = new Set<() => void>();

/** Google calls this when the map key is refused for the current website. */
export function onMapsRefused(listener: () => void): () => void {
  if (rejected) listener();
  failureListeners.add(listener);
  return () => failureListeners.delete(listener);
}

/** Loads the Google Maps script once, in the browser only. */
export function loadGoogleMaps(): Promise<typeof google.maps> {
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    const key: unknown = import.meta.env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"];
    const channel: unknown = import.meta.env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID"];
    if (typeof key !== "string" || key === "") {
      reject(new Error("The map is not set up."));
      return;
    }
    window.__kolahaiMapsReady = () => resolve(google.maps);
    window.gm_authFailure = () => {
      rejected = true;
      failureListeners.forEach((l) => l());
    };
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&callback=__kolahaiMapsReady&language=en&region=IN${typeof channel === "string" && channel ? `&channel=${encodeURIComponent(channel)}` : ""}`;
    script.async = true;
    script.onerror = () => {
      pending = null;
      script.remove();
      reject(new Error("The map could not be loaded."));
    };
    document.head.append(script);
  });
  return pending;
}
