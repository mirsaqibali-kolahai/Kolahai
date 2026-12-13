export interface Point {
  lat: number;
  lng: number;
}

export function distanceKm(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Orders stops so the driver always goes to the nearest remaining one next. */
export function planRoute<T extends Point>(start: Point, stops: readonly T[]): T[] {
  const remaining = [...stops];
  const route: T[] = [];
  let here: Point = start;
  while (remaining.length > 0) {
    let best = 0;
    let bestDist = Infinity;
    remaining.forEach((s, i) => {
      const d = distanceKm(here, s);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    const [next] = remaining.splice(best, 1);
    if (!next) break;
    route.push(next);
    here = next;
  }
  return route;
}

const pt = (p: Point) => `${p.lat},${p.lng}`;

export function stopNavigationUrl(stop: Point): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${pt(stop)}&travelmode=driving`;
}

// Google Maps links accept at most 9 waypoints before the destination.
export const MAX_STOPS_PER_LINK = 10;

export function routeNavigationUrl(stops: readonly Point[], factory?: Point): string | null {
  const leg = stops.slice(0, MAX_STOPS_PER_LINK);
  const last = leg[leg.length - 1];
  if (!last) return null;
  const waypoints = leg.slice(0, -1).map(pt).join("|");
  return (
    `https://www.google.com/maps/dir/?api=1&destination=${pt(last)}&travelmode=driving` +
    (factory ? `&origin=${pt(factory)}` : "") +
    (waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : "")
  );
}
