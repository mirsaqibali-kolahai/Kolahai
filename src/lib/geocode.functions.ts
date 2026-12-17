import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PlaceAddress } from "./address-schema";
import { placePoint, reverseGeocodePoint, suggestPlaces, type PlaceSuggestion } from "./geocode.server";
import type { Point } from "./route";
import { parseZoneMap, searchBounds } from "./zones";

const pointSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

type AddressResult = { ok: true; place: PlaceAddress } | { ok: false; reason: "outside" | "no_address" | "failed" };

/** The readable Google Maps address for the pin a signed-in customer confirmed. */
export const lookupPinAddress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => pointSchema.parse(d))
  .handler(async ({ data, context }): Promise<AddressResult> => {
    // The database decides: inside a delivery zone taking orders, or inside Srinagar before any zone exists.
    const { data: open, error } = await context.supabase.rpc("delivery_point_open", { _lat: data.lat, _lng: data.lng });
    if (error) {
      console.error("delivery_point_open failed", error.message);
      return { ok: false, reason: "failed" };
    }
    if (!open) return { ok: false, reason: "outside" };
    try {
      const place = await reverseGeocodePoint(data);
      return place ? { ok: true, place } : { ok: false, reason: "no_address" };
    } catch (error) {
      console.error("lookupPinAddress failed", error);
      return { ok: false, reason: "failed" };
    }
  });

const searchSchema = z.object({ input: z.string().trim().min(3).max(80), sessionToken: z.string().uuid() });

export const searchDeliveryPlaces = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => searchSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; suggestions: PlaceSuggestion[] } | { ok: false }> => {
    try {
      const { data: map, error } = await context.supabase.rpc("delivery_zone_map");
      if (error) throw new Error(error.message);
      // Suggestions stay inside the areas delivered to; none when no zone is taking orders.
      const bounds = searchBounds(parseZoneMap(map));
      return { ok: true, suggestions: bounds ? await suggestPlaces(data.input, data.sessionToken, bounds) : [] };
    } catch (error) {
      console.error("searchDeliveryPlaces failed", error);
      return { ok: false };
    }
  });

const placeSchema = z.object({ placeId: z.string().min(1).max(300).regex(/^[\w-]+$/), sessionToken: z.string().uuid() });

export const findPlacePoint = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => placeSchema.parse(d))
  .handler(async ({ data }): Promise<{ ok: true; point: Point } | { ok: false }> => {
    try {
      return { ok: true, point: await placePoint(data.placeId, data.sessionToken) };
    } catch (error) {
      console.error("findPlacePoint failed", error);
      return { ok: false };
    }
  });
