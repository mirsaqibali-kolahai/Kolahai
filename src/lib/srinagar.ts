// Where delivery is offered until the admin draws delivery zones; the scheduling trigger in the database mirrors it.
export const SRINAGAR_BOUNDS = { minLat: 33.95, maxLat: 34.25, minLng: 74.65, maxLng: 75.0 };

/**
 * The widest area any saved pin or delivery zone may lie in (the Kashmir valley).
 * Keep in sync with the lat/lng checks on public.orders and public.addresses and with valid_zone_boundary().
 */
export const SERVICE_ENVELOPE = { minLat: 33.3, maxLat: 34.8, minLng: 73.9, maxLng: 75.7 };

type Bounds = typeof SRINAGAR_BOUNDS;

function within(b: Bounds, lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;
}

export function isInSrinagar(lat: number, lng: number): boolean {
  return within(SRINAGAR_BOUNDS, lat, lng);
}

export function isInServiceEnvelope(lat: number, lng: number): boolean {
  return within(SERVICE_ENVELOPE, lat, lng);
}
