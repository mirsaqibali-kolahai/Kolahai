import { z } from "zod";

/** Area name from Google Maps; some pins have none, so it may be empty. */
export const localitySchema = z.string().trim().max(120);
/** PIN code from Google Maps; not every pin has one. */
export const pinCodeSchema = z.string().trim().regex(/^(\d{6})?$/, "Enter the 6-digit PIN code");

/** The parts of a Google Maps address kept with a pin, without any coordinates. */
export const addressComponentsSchema = z
  .array(z.object({ name: z.string().max(200), types: z.array(z.string().max(60)).max(12) }))
  .max(30);

/** The readable address Google Maps returned for one confirmed map pin. */
export const placeAddressSchema = z.object({
  /** Short readable address, such as "Residency Road, Lal Chowk, Srinagar". */
  address: z.string().trim().min(5, "Choose your delivery location on the map").max(300),
  locality: localitySchema,
  city: z.string().trim().max(120),
  pinCode: pinCodeSchema,
  formattedAddress: z.string().trim().max(500),
  placeId: z.string().max(300).nullable(),
  components: addressComponentsSchema,
});

export type PlaceAddress = z.infer<typeof placeAddressSchema>;

export const addressLabelSchema = z.string().trim().min(1, "Give this address a name, like Home").max(40);
export const landmarkSchema = z.string().trim().max(120);

/** "Residency Road, Lal Chowk, Srinagar – 190001": the address as drivers, admins and customers read it. */
export function formatFullAddress(a: { address: string; locality: string; pin_code: string }): string {
  // Google's short address already names the area; older typed addresses do not.
  const hasLocality = a.locality !== "" && a.address.toLowerCase().includes(a.locality.toLowerCase());
  return `${a.address}${a.locality && !hasLocality ? `, ${a.locality}` : ""}${a.pin_code ? ` – ${a.pin_code}` : ""}`;
}

/** A saved address can be reused for an order once it has a readable address; its map pin is always stored. */
export function isCompleteAddress(a: { address: string }): boolean {
  return a.address.trim().length >= 5;
}
