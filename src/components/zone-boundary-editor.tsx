import { Check, Plus, Trash2, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loadGoogleMaps, onMapsRefused } from "@/lib/google-maps-loader";
import type { Point } from "@/lib/route";
import { isInServiceEnvelope } from "@/lib/srinagar";
import { MAX_ZONE_POINTS, MIN_ZONE_POINTS } from "@/lib/zones";

const SRINAGAR_CENTRE: Point = { lat: 34.0837, lng: 74.7973 };
// Google Maps draws with literal colours; these are the brand's ocean blue and navy.
const ZONE_COLOUR = "#087ECA";
const OTHER_COLOUR = "#0B2545";

const round = (value: number) => Math.round(value * 1e6) / 1e6;

/**
 * Full-screen map for drawing one delivery zone. Tapping the map adds a corner, corners can be
 * dragged, and nothing is saved until the admin presses OK.
 */
export function ZoneBoundaryEditor({ title, initial, others, saving, onSave, onCancel }: { title: string; initial: readonly Point[]; others: readonly { name: string; boundary: readonly Point[] }[]; saving: boolean; onSave: (boundary: Point[]) => void; onCancel: () => void }) {
  const [points, setPoints] = useState<Point[]>([...initial]);
  const [mapState, setMapState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [note, setNote] = useState("");
  const [holder, setHolder] = useState<HTMLDivElement | null>(null);
  const polygon = useRef<google.maps.Polygon | null>(null);
  // Corners typed in before the map finished loading are drawn once it has.
  const latest = useRef(points);
  latest.current = points;
  const full = points.length >= MAX_ZONE_POINTS;

  /** Shows the given corners on the map and keeps the list in step with every edit made there. */
  function bind(shape: google.maps.Polygon, next: readonly Point[]) {
    shape.setPath(next.map((p) => ({ lat: p.lat, lng: p.lng })));
    const path = shape.getPath();
    // A map that Google refused hands back unusable shapes.
    if (!path) return;
    const sync = () => setPoints(path.getArray().map((p) => ({ lat: round(p.lat()), lng: round(p.lng()) })));
    path.addListener("insert_at", sync);
    path.addListener("remove_at", sync);
    path.addListener("set_at", sync);
  }

  function apply(next: Point[]) {
    setPoints(next);
    setNote("");
    if (polygon.current) bind(polygon.current, next);
  }

  useEffect(() => {
    if (!holder) return;
    let cancelled = false;
    let refused = false;
    const drawn: google.maps.Polygon[] = [];
    const stopListening = onMapsRefused(() => { refused = true; polygon.current = null; if (!cancelled) setMapState("unavailable"); });
    loadGoogleMaps()
      .then((maps) => {
        if (cancelled || refused) return;
        const map = new maps.Map(holder, { center: SRINAGAR_CENTRE, zoom: 11, clickableIcons: false, streetViewControl: false, fullscreenControl: false, gestureHandling: "greedy" });
        for (const other of others) {
          drawn.push(new maps.Polygon({ map, paths: other.boundary.map((p) => ({ lat: p.lat, lng: p.lng })), clickable: false, strokeColor: OTHER_COLOUR, strokeOpacity: 0.6, strokeWeight: 1, fillColor: OTHER_COLOUR, fillOpacity: 0.08 }));
        }
        const shape = new maps.Polygon({ map, editable: true, strokeColor: ZONE_COLOUR, strokeWeight: 3, fillColor: ZONE_COLOUR, fillOpacity: 0.2 });
        drawn.push(shape);
        const start = latest.current;
        bind(shape, start);
        polygon.current = shape;
        const add = (event: google.maps.MapMouseEvent) => {
          const path = shape.getPath();
          if (!event.latLng || path.getLength() >= MAX_ZONE_POINTS) return;
          if (!isInServiceEnvelope(event.latLng.lat(), event.latLng.lng())) {
            setNote("That point is outside Kashmir.");
            return;
          }
          setNote("");
          path.push(event.latLng);
        };
        map.addListener("click", add);
        // Double-tapping a corner removes it.
        shape.addListener("dblclick", (event: google.maps.PolyMouseEvent) => {
          if (event.vertex != null) shape.getPath().removeAt(event.vertex);
        });
        if (start.length > 0) {
          const bounds = new maps.LatLngBounds();
          for (const p of start) bounds.extend(p);
          map.fitBounds(bounds, 48);
        }
        setMapState((state) => (state === "unavailable" ? state : "ready"));
      })
      .catch(() => { if (!cancelled) setMapState("unavailable"); });
    return () => {
      cancelled = true;
      stopListening();
      for (const shape of drawn) shape.setMap(null);
      polygon.current = null;
    };
    // The map is created once per opening; later edits go through the polygon itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holder]);

  function addTyped(e: FormEvent) {
    e.preventDefault();
    const next = { lat: Number(lat), lng: Number(lng) };
    if (lat.trim() === "" || lng.trim() === "" || !isInServiceEnvelope(next.lat, next.lng)) {
      setNote("Enter a latitude and longitude inside Kashmir.");
      return;
    }
    apply([...points, { lat: round(next.lat), lng: round(next.lng) }]);
    setLat("");
    setLng("");
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent className="top-0 left-0 flex h-[100svh] w-screen data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:rounded-none" onInteractOutside={(e) => e.preventDefault()}>
        <div className="border-b border-border px-4 py-3 pr-12">
          <DialogTitle className="truncate">{title}</DialogTitle>
          <DialogDescription className="mt-1 text-sm">Tap the map to add each corner of the zone, in order around its edge. Drag a corner to move it; double-tap a corner to remove it.</DialogDescription>
        </div>
        <div className="relative isolate min-h-0 flex-1 bg-secondary">
          {/* Kept mounted even when unavailable: the map script still holds on to this element. */}
          <div ref={setHolder} className={`size-full ${mapState === "unavailable" ? "hidden" : ""}`} aria-label="Map for drawing the delivery zone" />
          {mapState === "loading" ? <p className="absolute inset-0 -z-10 flex items-center justify-center text-sm text-muted-foreground">Loading map…</p> : null}
          {mapState === "unavailable" ? <p className="p-4 text-sm text-secondary-foreground">The map can't be shown right now. You can still add the corners of the zone by latitude and longitude below.</p> : null}
        </div>
        <div className="border-t border-border bg-background">
        <div className="max-h-[36svh] overflow-y-auto px-4 pt-3">
          <p data-testid="zone-point-count" className="text-sm font-semibold">{points.length} {points.length === 1 ? "corner" : "corners"}{points.length < MIN_ZONE_POINTS ? ` · add at least ${MIN_ZONE_POINTS}` : ""}{full ? ` · the most a zone can have` : ""}</p>
          {note ? <p role="alert" className="mt-1 text-sm font-medium text-destructive">{note}</p> : null}
          <details className="mt-2 text-sm" {...(mapState === "unavailable" ? { open: true } : {})}>
            <summary className="cursor-pointer font-medium text-primary">Corners by latitude and longitude</summary>
            <form onSubmit={addTyped} className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
              <div><Label htmlFor="zone-lat">Latitude</Label><Input id="zone-lat" inputMode="decimal" className="mt-1 h-10" placeholder="34.0837" value={lat} onChange={(e) => setLat(e.target.value)} /></div>
              <div><Label htmlFor="zone-lng">Longitude</Label><Input id="zone-lng" inputMode="decimal" className="mt-1 h-10" placeholder="74.7973" value={lng} onChange={(e) => setLng(e.target.value)} /></div>
              <Button type="submit" variant="secondary" className="h-10" disabled={full}><Plus />Add corner</Button>
            </form>
            {points.length > 0 ? (
              <ol className="mt-2 grid gap-1 sm:grid-cols-2" aria-label="Zone corners">
                {points.map((p, i) => (
                  <li key={`${i}-${p.lat}-${p.lng}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-secondary/60 px-2.5 py-1">
                    <span className="min-w-0 truncate tabular-nums">{i + 1}. {p.lat.toFixed(5)}, {p.lng.toFixed(5)}</span>
                    <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Remove corner ${i + 1}`} onClick={() => apply(points.filter((_, at) => at !== i))}><Trash2 /></Button>
                  </li>
                ))}
              </ol>
            ) : null}
          </details>
        </div>
          {/* Always in view, however long the list of corners grows. */}
          <div className="flex flex-wrap gap-2 px-4 py-3">
            <Button type="button" variant="outline" disabled={points.length === 0} onClick={() => apply(points.slice(0, -1))}><Undo2 />Undo last corner</Button>
            <Button type="button" variant="outline" disabled={points.length === 0} onClick={() => apply([])}><Trash2 />Clear all</Button>
            <span className="grow" />
            <Button type="button" variant="outline" onClick={onCancel}><X />Cancel</Button>
            <Button type="button" disabled={saving || points.length < MIN_ZONE_POINTS} onClick={() => onSave(points)}><Check />{saving ? "Saving…" : "OK — Save boundary"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
