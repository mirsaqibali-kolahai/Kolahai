import { z } from "zod";
import { BUSINESS_MAX_JARS } from "./pricing";
import { placeAddressSchema } from "./address-schema";

export const CHECKOUT_DRAFT_KEY = "kolahai.checkout-draft";
// The widest limit any account has; checkout clamps a restored draft to the signed-in account's own limit.
const quantity = z.number().int().min(1).max(BUSINESS_MAX_JARS);
export const checkoutDraftSchema = z.object({
  savedAt: z.number(),
  choice: z.enum(["refill", "new"]).nullable(),
  refillQty: quantity,
  newQty: quantity,
  extraRefills: z.number().int().min(0).max(BUSINESS_MAX_JARS),
  name: z.string().max(80), phone: z.string().max(10), landmark: z.string().max(120),
  payment: z.enum(["cod", "online"]),
  chosenDate: z.string().nullable(),
  place: placeAddressSchema.extend({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable(),
}).refine((d) => d.newQty + d.extraRefills <= BUSINESS_MAX_JARS);
export type CheckoutDraft = z.infer<typeof checkoutDraftSchema>;
/** Short-lived, same-tab draft only, not an account address or a saved order. */
export function parseCheckoutDraft(raw: string | null, now: number): CheckoutDraft | null {
  if (!raw) return null;
  try {
    const parsed = checkoutDraftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.savedAt > now || now - parsed.data.savedAt > 30 * 60_000) return null;
    return parsed.data;
  } catch { return null; }
}
