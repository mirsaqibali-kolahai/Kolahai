import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { addressComponentsSchema, type PlaceAddress } from "./address-schema";

export const myAddressesQuery = (userId: string) =>
  queryOptions({
    queryKey: ["addresses", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("addresses")
        .select("id, label, address, locality, city, pin_code, landmark, lat, lng, formatted_address, place_id, address_components, is_default")
        .eq("user_id", userId)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });

type SavedAddress = Pick<Tables<"addresses">, "address" | "locality" | "city" | "pin_code" | "formatted_address" | "place_id" | "address_components" | "lat" | "lng">;

/** A saved address as the pin and readable address an order is placed with. */
export function savedPlace(a: SavedAddress): PlaceAddress & { lat: number; lng: number } {
  return {
    lat: a.lat,
    lng: a.lng,
    address: a.address,
    locality: a.locality,
    city: a.city,
    pinCode: a.pin_code,
    formattedAddress: a.formatted_address,
    placeId: a.place_id,
    components: addressComponentsSchema.catch([]).parse(a.address_components ?? []),
  };
}

/** Prefer the flagged default; a sole saved address is a safe fallback. */
export function initialCheckoutAddress<T extends { is_default: boolean }>(addresses: T[]): T | null {
  return addresses.find((a) => a.is_default) ?? (addresses.length === 1 ? addresses[0] ?? null : null);
}
