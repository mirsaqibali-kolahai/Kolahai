import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CircleCheck, LocateFixed, MapPin, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PlaceAddress } from "@/lib/address-schema";
import { getCurrentPosition } from "@/lib/geo";
import { findPlacePoint, lookupPinAddress, searchDeliveryPlaces } from "@/lib/geocode.functions";
import type { PlaceSuggestion } from "@/lib/geocode.server";
import { loadGoogleMaps, onMapsRefused } from "@/lib/google-maps-loader";
import type { Point } from "@/lib/route";
import { zoneMapQuery } from "@/lib/delivery-queries";
import { isDeliverable } from "@/lib/zones";

/** A confirmed map pin together with the address Google Maps returned for it. */
export type PickedLocation = PlaceAddress & Point;

const SRINAGAR_CENTRE: Point = { lat: 34.0837, lng: 74.7973 };

/**
 * The customer moves a pin (map, search or their own position) and then confirms it.
 * Only a confirmed pin is reported, always with the address fetched for that exact pin.
 */
export function LocationPicker({ initial, onConfirm, onCancel, cancelLabel }: { initial: Point | null; onConfirm: (location: PickedLocation) => void; onCancel?: () => void; cancelLabel?: string }) {
  const [point, setPoint] = useState<Point | null>(initial);
  const [mapState, setMapState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [locating, setLocating] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searchNote, setSearchNote] = useState("");
  const [moving, setMoving] = useState(false);
  const [movedTo, setMovedTo] = useState("");
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const marker = useRef<google.maps.Marker | null>(null);
  const session = useRef<string | null>(null);
  const searchRun = useRef(0);
  const lookup = useServerFn(lookupPinAddress);
  const search = useServerFn(searchDeliveryPlaces);
  const findPoint = useServerFn(findPlacePoint);

  // Delivery zones the admin has switched on; before the first zone exists, all of Srinagar.
  const { data: zoneMap } = useSuspenseQuery(zoneMapQuery);
  const outside = point !== null && !isDeliverable(zoneMap, point);
  const outsideText = zoneMap.zoned ? "We don't deliver to this location yet. Move the pin to an area we deliver to." : "This location is outside Srinagar. We only deliver inside Srinagar.";

  function movePin(next: Point) {
    setPoint(next);
    setError("");
    setRetry(false);
    setMovedTo("");
  }

  // The map: tapping it or dragging the pin moves the delivery location.
  useEffect(() => {
    let cancelled = false;
    let refused = false;
    const stopListening = onMapsRefused(() => { refused = true; if (!cancelled) setMapState("unavailable"); });
    loadGoogleMaps()
      .then((maps) => {
        if (cancelled || refused || !holder.current) return;
        const created = new maps.Map(holder.current, {
          center: initial ?? SRINAGAR_CENTRE,
          zoom: initial ? 17 : 12,
          clickableIcons: false,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          gestureHandling: "greedy",
        });
        created.addListener("click", (event: google.maps.MapMouseEvent) => {
          if (event.latLng) movePin({ lat: event.latLng.lat(), lng: event.latLng.lng() });
        });
        map.current = created;
        setMapState((state) => (state === "unavailable" ? state : "ready"));
      })
      .catch(() => { if (!cancelled) setMapState("unavailable"); });
    return () => {
      cancelled = true;
      stopListening();
      marker.current?.setMap(null);
      marker.current = null;
      map.current = null;
    };
    // The map is created once; later pin moves are applied by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const current = map.current;
    if (mapState !== "ready" || !current || !point) return;
    if (!marker.current) {
      const created = new google.maps.Marker({ map: current, position: point, draggable: true, title: "Delivery location" });
      created.addListener("dragend", () => {
        const at = created.getPosition();
        if (at) movePin({ lat: at.lat(), lng: at.lng() });
      });
      marker.current = created;
    } else {
      marker.current.setPosition(point);
    }
    current.panTo(point);
    if ((current.getZoom() ?? 0) < 16) current.setZoom(17);
  }, [point, mapState]);

  // Place suggestions, a moment after the customer stops typing.
  useEffect(() => {
    const text = query.trim();
    const run = ++searchRun.current;
    if (text.length < 3) {
      setSuggestions([]);
      setSearchNote("");
      return;
    }
    const timer = window.setTimeout(async () => {
      session.current ??= crypto.randomUUID();
      try {
        const result = await search({ data: { input: text, sessionToken: session.current } });
        if (run !== searchRun.current) return;
        setSuggestions(result.ok ? result.suggestions : []);
        setSearchNote(!result.ok ? "Search isn't available right now. Move the pin or use your current location." : result.suggestions.length === 0 ? (zoneMap.zoned ? "No places found in our delivery areas for that search." : "No places found in Srinagar for that search.") : "");
      } catch {
        if (run === searchRun.current) setSearchNote("Search isn't available right now. Move the pin or use your current location.");
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, search, zoneMap.zoned]);

  async function choose(suggestion: PlaceSuggestion) {
    const token = session.current ?? crypto.randomUUID();
    session.current = null;
    searchRun.current++;
    setSuggestions([]);
    setQuery("");
    setMoving(true);
    try {
      const result = await findPoint({ data: { placeId: suggestion.placeId, sessionToken: token } });
      if (result.ok) {
        movePin(result.point);
        setMovedTo(suggestion.text);
      } else setSearchNote("We couldn't open that place. Try another search or move the pin.");
    } catch {
      setSearchNote("We couldn't open that place. Try another search or move the pin.");
    } finally {
      setMoving(false);
    }
  }

  async function locate() {
    setLocating(true);
    try {
      movePin(await getCurrentPosition());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't get your location.");
    } finally {
      setLocating(false);
    }
  }

  async function confirm() {
    if (!point) {
      setError("Choose your delivery location first.");
      return;
    }
    if (outside) return;
    setConfirming(true);
    setError("");
    try {
      const result = await lookup({ data: point });
      if (result.ok) {
        setRetry(false);
        onConfirm({ ...result.place, lat: point.lat, lng: point.lng });
        return;
      }
      setRetry(result.reason !== "outside");
      setError(
        result.reason === "outside"
          ? outsideText
          : result.reason === "no_address"
            ? "Google Maps has no address for this exact spot. Your pin is kept — move it slightly or try again."
            : "We couldn't fetch the address for your pin. Your pin is kept — please try again.",
      );
    } catch {
      setRetry(true);
      setError("We couldn't fetch the address for your pin. Your pin is kept — please try again.");
    } finally {
      setConfirming(false);
    }
  }

  return (
    <div className="flex flex-col gap-3" data-testid="location-picker">
      <div>
        <Label htmlFor="place-search">Search for your area or a nearby place</Label>
        <div className="relative mt-1.5">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input id="place-search" className="h-11 pl-9" placeholder="e.g. Residency Road, Lal Chowk" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
        </div>
        {suggestions.length > 0 ? (
          <ul className="mt-1.5 overflow-hidden rounded-2xl border border-input bg-card shadow-card" aria-label="Place suggestions">
            {suggestions.map((s) => (
              <li key={s.placeId} className="border-b border-input last:border-b-0">
                <button type="button" className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-secondary" onClick={() => void choose(s)}>
                  <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0">{s.text}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {searchNote ? <p className="mt-1.5 text-sm text-muted-foreground">{searchNote}</p> : null}
      </div>

      {mapState === "unavailable" ? (
        <p className="rounded-2xl bg-secondary/60 px-3.5 py-3 text-sm text-secondary-foreground">The map can't be shown right now. Search for your place or use your current location instead.</p>
      ) : null}
      {/* Kept mounted even when unavailable: the map script still holds on to this element. */}
      {(
        <div className={`relative isolate h-64 overflow-hidden rounded-2xl bg-secondary sm:h-72 ${mapState === "unavailable" ? "hidden" : ""}`}>
          <div ref={holder} className="size-full" aria-label="Map for choosing your delivery location" />
          {mapState === "loading" ? <p className="absolute inset-0 -z-10 flex items-center justify-center text-sm text-muted-foreground">Loading map…</p> : null}
        </div>
      )}
      {mapState === "ready" ? <p className="text-sm text-muted-foreground">Tap the map or drag the pin to the exact spot where the jar should be delivered.</p> : null}

      <Button type="button" variant="secondary" className="h-11 w-full rounded-full" onClick={() => void locate()} disabled={locating}>
        <LocateFixed />
        {locating ? "Finding you…" : "Use my current location"}
      </Button>

      {point && !outside && !error ? (
        <p data-testid="pin-status" className="flex items-center gap-1.5 rounded-xl bg-success-soft px-3 py-2 text-sm font-medium text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">{movedTo ? `Pin moved to ${movedTo}. Confirm it to see the address.` : "Pin placed inside our delivery area. Confirm it to see the address."}</span>
        </p>
      ) : null}
      {outside ? <p data-testid="pin-outside" className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-destructive">{outsideText}</p> : null}
      {error ? <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-destructive">{error}</p> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-12 flex-1 rounded-full text-base" onClick={() => void confirm()} disabled={confirming || moving || outside || !point}>
          {confirming ? "Fetching address…" : moving ? "Moving pin…" : retry ? "Try again" : "Confirm this location"}
        </Button>
        {onCancel ? <Button type="button" variant="outline" className="h-12 rounded-full" onClick={onCancel}>{cancelLabel ?? "Cancel"}</Button> : null}
      </div>
    </div>
  );
}
