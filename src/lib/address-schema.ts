import { z } from "zod";

export const localitySchema = z.string().trim().min(2, "Enter your locality or area").max(120);
export const pinCodeSchema = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit PIN code");

export const addressInputSchema = z.object({
  label: z.string().trim().min(1, "Give this address a name, like Home").max(40),
  address: z.string().trim().min(5, "Enter the full address").max(300),
  locality: localitySchema,
  pinCode: pinCodeSchema,
  landmark: z.string().trim().max(120),
});

/** "House 12, Rajbagh – 190008": the address as drivers, admins and customers read it. */
export function formatFullAddress(a: { address: string; locality: string; pin_code: string }): string {
  return `${a.address}${a.locality ? `, ${a.locality}` : ""}${a.pin_code ? ` – ${a.pin_code}` : ""}`;
}

/** A saved address can be reused for an order only once it has every required part. */
export function isCompleteAddress(a: { address: string; locality: string; pin_code: string }): boolean {
  return a.address.trim().length >= 5 && a.locality.trim().length >= 2 && /^\d{6}$/.test(a.pin_code);
}
