import { z } from "zod";
import { summarizeGeocode } from "./geocode-format";
import type { PlaceAddress } from "./address-schema";
import type { Point } from "./route";
import { SRINAGAR_BOUNDS } from "./srinagar";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_maps";

function gatewayHeaders(): Record<string, string> {
  const key = process.env["GOOGLE_MAPS_API_KEY"];
  const appKey = process.env["LOVABLE_API_KEY"];
  if (!key || !appKey) throw new Error("Google Maps is not connected.");
  return { Authorization: `Bearer ${appKey}`, "X-Connection-Api-Key": key };
}

async function failure(label: string, response: Response): Promise<Error> {
  const body = await response.text();
  console.error(`${label} failed [${response.status}]: ${body}`);
  if (response.status === 403 && body.includes("API_KEY_SERVICE_BLOCKED")) return new Error(`${label}: the Google Maps server key does not allow this service.`);
  if (response.status === 403 && body.includes("API_KEY_HTTP_REFERRER_BLOCKED")) return new Error(`${label}: the Google Maps server key is website-restricted.`);
  return new Error(`${label} failed [${response.status}]`);
}

const geocodeSchema = z.object({
  status: z.string(),
  error_message: z.string().optional(),
  results: z
    .array(z.object({
      address_components: z.array(z.object({ long_name: z.string(), types: z.array(z.string()).default([]) })).default([]),
      formatted_address: z.string().default(""),
      place_id: z.string().optional(),
      types: z.array(z.string()).default([]),
    }))
    .default([]),
});

/** The readable address for one exact pin; null when Google has no address there. */
export async function reverseGeocodePoint(point: Point): Promise<PlaceAddress | null> {
  const response = await fetch(`${GATEWAY_URL}/maps/api/geocode/json?latlng=${point.lat},${point.lng}&language=en&region=in`, { headers: gatewayHeaders(), signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw await failure("Address lookup", response);
  const body = geocodeSchema.parse(await response.json());
  if (body.status === "ZERO_RESULTS") return null;
  if (body.status !== "OK") {
    console.error(`Address lookup returned ${body.status}: ${body.error_message ?? ""}`);
    throw new Error(`Address lookup returned ${body.status}`);
  }
  return summarizeGeocode(body.results);
}

const suggestionsSchema = z.object({
  suggestions: z.array(z.object({ placePrediction: z.object({ placeId: z.string(), text: z.object({ text: z.string() }) }).optional() })).default([]),
});

export interface PlaceSuggestion {
  placeId: string;
  text: string;
}

/** Place suggestions inside the delivery area only. */
export async function suggestPlaces(input: string, sessionToken: string): Promise<PlaceSuggestion[]> {
  const b = SRINAGAR_BOUNDS;
  const response = await fetch(`${GATEWAY_URL}/places/v1/places:autocomplete`, {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: { ...gatewayHeaders(), "Content-Type": "application/json", "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text" },
    body: JSON.stringify({
      input,
      sessionToken,
      languageCode: "en",
      regionCode: "in",
      locationRestriction: { rectangle: { low: { latitude: b.minLat, longitude: b.minLng }, high: { latitude: b.maxLat, longitude: b.maxLng } } },
    }),
  });
  if (!response.ok) throw await failure("Place search", response);
  const body = suggestionsSchema.parse(await response.json());
  return body.suggestions.flatMap((s) => (s.placePrediction ? [{ placeId: s.placePrediction.placeId, text: s.placePrediction.text.text }] : [])).slice(0, 5);
}

const locationSchema = z.object({ location: z.object({ latitude: z.number(), longitude: z.number() }) });

/** Where a chosen suggestion is, so the pin can be moved there. */
export async function placePoint(placeId: string, sessionToken: string): Promise<Point> {
  const response = await fetch(`${GATEWAY_URL}/places/v1/places/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(sessionToken)}`, {
    headers: { ...gatewayHeaders(), "X-Goog-FieldMask": "location" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw await failure("Place lookup", response);
  const { location } = locationSchema.parse(await response.json());
  return { lat: location.latitude, lng: location.longitude };
}
