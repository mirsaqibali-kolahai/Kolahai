import { z } from "zod";
import type { Point } from "./route";
import { SERVICE_ENVELOPE, SRINAGAR_BOUNDS, isInSrinagar } from "./srinagar";

export const MIN_ZONE_POINTS = 3;
export const MAX_ZONE_POINTS = 200;

const zonePointSchema = z.object({
  lat: z.number().min(SERVICE_ENVELOPE.minLat).max(SERVICE_ENVELOPE.maxLat),
  lng: z.number().min(SERVICE_ENVELOPE.minLng).max(SERVICE_ENVELOPE.maxLng),
});

/** The corner points of one delivery zone, in drawing order. */
export const boundarySchema = z.array(zonePointSchema).min(MIN_ZONE_POINTS).max(MAX_ZONE_POINTS);

export interface ZoneArea {
  id: string;
  boundary: Point[];
}

/** What a customer's device knows: whether zones are in use, and the outlines of the zones taking orders now. */
export interface ZoneMap {
  zoned: boolean;
  zones: ZoneArea[];
}

const zoneMapSchema = z.object({ zoned: z.boolean(), zones: z.array(z.object({ id: z.string(), boundary: boundarySchema })) });

export function parseZoneMap(value: unknown): ZoneMap {
  return zoneMapSchema.parse(value);
}

export function parseBoundary(value: unknown): Point[] {
  return boundarySchema.catch([]).parse(value);
}

/** Ray casting; the database decides with the same rule in point_in_boundary(). */
export function pointInBoundary(point: Point, boundary: readonly Point[]): boolean {
  if (boundary.length < MIN_ZONE_POINTS) return false;
  let inside = false;
  let previous = boundary[boundary.length - 1];
  for (const current of boundary) {
    if (
      previous &&
      current.lat > point.lat !== previous.lat > point.lat &&
      point.lng < ((previous.lng - current.lng) * (point.lat - current.lat)) / (previous.lat - current.lat) + current.lng
    ) {
      inside = !inside;
    }
    previous = current;
  }
  return inside;
}

/** The first zone, in the order given, that contains the point. */
export function zoneAt<T extends { boundary: readonly Point[] }>(zones: readonly T[], point: Point): T | null {
  return zones.find((zone) => pointInBoundary(point, zone.boundary)) ?? null;
}

/** With zones in use, only a pin inside a zone taking orders can be delivered to; before the first zone, anywhere in Srinagar. */
export function isDeliverable(map: ZoneMap, point: Point): boolean {
  return map.zoned ? zoneAt(map.zones, point) !== null : isInSrinagar(point.lat, point.lng);
}

/** The rectangle place search is limited to; null when no zone is taking orders. */
export function searchBounds(map: ZoneMap): typeof SRINAGAR_BOUNDS | null {
  if (!map.zoned) return SRINAGAR_BOUNDS;
  const points = map.zones.flatMap((zone) => zone.boundary);
  if (points.length === 0) return null;
  return {
    minLat: Math.min(...points.map((p) => p.lat)),
    maxLat: Math.max(...points.map((p) => p.lat)),
    minLng: Math.min(...points.map((p) => p.lng)),
    maxLng: Math.max(...points.map((p) => p.lng)),
  };
}

export type ZoneStatus = "active" | "disabled" | "no_driver" | "driver_unavailable";

/** A zone without a driver is never active; the database applies the same rule in delivery_active_zone_rows(). */
export function zoneStatus(
  zone: { enabled: boolean; driver_email: string | null },
  driver: { available: boolean; capacity_jars: number | null; ready: boolean } | undefined,
): ZoneStatus {
  if (!zone.driver_email || !driver) return "no_driver";
  if (!zone.enabled) return "disabled";
  if (!driver.available || !driver.capacity_jars || !driver.ready) return "driver_unavailable";
  return "active";
}

/**
 * Waiting orders per zone for route preparation. An order keeps the zone it was booked in;
 * one booked before zones existed joins the zone its pin lies in. Orders of a zone that is not
 * taking part stay waiting.
 */
export function groupStopsByZone<T extends Point & { zoneId: string | null }>(stops: readonly T[], zones: readonly ZoneArea[]): { byZone: Map<string, T[]>; waiting: T[] } {
  const byZone = new Map<string, T[]>(zones.map((zone) => [zone.id, []]));
  const waiting: T[] = [];
  for (const stop of stops) {
    const list = byZone.get(stop.zoneId ?? zoneAt(zones, stop)?.id ?? "");
    if (list) list.push(stop);
    else waiting.push(stop);
  }
  return { byZone, waiting };
}
