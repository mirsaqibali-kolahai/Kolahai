import type { PlaceAddress } from "./address-schema";

export interface GeocodeComponent {
  long_name: string;
  types: string[];
}

export interface GeocodeResult {
  address_components: GeocodeComponent[];
  formatted_address: string;
  place_id?: string | undefined;
  types: string[];
}

/**
 * Turns Google's reverse-geocoding results for one pin into the short address customers read:
 * road first, then neighbourhood, then city. Without a road it uses the most exact area names.
 * Returns null when Google gave nothing readable for the pin.
 */
export function summarizeGeocode(results: readonly GeocodeResult[]): PlaceAddress | null {
  // Plus codes ("3RC5+VH Srinagar") are identifiers, not addresses.
  const usable = results.filter((r) => !r.types.includes("plus_code"));
  const best = usable[0];
  if (!best) return null;
  const find = (from: readonly GeocodeResult[], ...types: string[]) => {
    for (const type of types) {
      for (const r of from) {
        const hit = r.address_components.find((c) => c.types.includes(type) && c.long_name.trim() !== "");
        if (hit) return hit.long_name.trim();
      }
    }
    return "";
  };
  // The first results are the closest to the pin; a road from further down the list could be streets away.
  const nearby = usable.slice(0, 3);
  const foundRoad = find(nearby, "route");
  const road = /unnamed/i.test(foundRoad) ? "" : foundRoad;
  const neighbourhood = find([best], "neighborhood") || find(nearby, "neighborhood");
  const sublocality = find([best], "sublocality_level_1", "sublocality") || find(usable, "sublocality_level_1", "sublocality");
  const city = find(usable, "locality", "administrative_area_level_3", "administrative_area_level_2");
  const pinCode = find(usable, "postal_code");
  const area = neighbourhood || sublocality;
  const parts = road ? [road, area, city] : [neighbourhood, sublocality, city];
  const seen = new Set<string>();
  const address = parts
    .filter((p) => {
      const key = p.toLowerCase();
      if (!p || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(", ");
  if (address.length < 5) return null;
  return {
    address: address.slice(0, 300),
    locality: (area || city).slice(0, 120),
    city: city.slice(0, 120),
    pinCode: /^\d{6}$/.test(pinCode) ? pinCode : "",
    formattedAddress: best.formatted_address.slice(0, 500),
    placeId: best.place_id ? best.place_id.slice(0, 300) : null,
    components: best.address_components.slice(0, 30).map((c) => ({ name: c.long_name.slice(0, 200), types: c.types.slice(0, 12).map((t) => t.slice(0, 60)) })),
  };
}
