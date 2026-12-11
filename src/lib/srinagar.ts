// Delivery area: Srinagar only. Keep in sync with the lat/lng checks on public.orders.
export const SRINAGAR_BOUNDS = { minLat: 33.95, maxLat: 34.25, minLng: 74.65, maxLng: 75.0 };

export function isInSrinagar(lat: number, lng: number): boolean {
  const b = SRINAGAR_BOUNDS;
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= b.minLat &&
    lat <= b.maxLat &&
    lng >= b.minLng &&
    lng <= b.maxLng
  );
}
