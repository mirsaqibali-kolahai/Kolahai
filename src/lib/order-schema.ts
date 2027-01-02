import { z } from "zod";
import { BUSINESS_MAX_JARS } from "./pricing";
import { placeAddressSchema } from "./address-schema";

/** The delivery address fields are Google Maps' readable address for the confirmed pin (lat/lng). */
export const orderInputSchema = placeAddressSchema.extend({
  customerName: z.string().trim().min(2, "Enter your name").max(80),
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number"),
  landmark: z.string().trim().max(120),
  /** The saved address being reused or edited; it becomes the default for future orders. */
  addressId: z.string().uuid().optional(),
  /** Every filled jar to deliver: refills plus new jars. The server keeps home customers at 20; only approved businesses may go higher. */
  quantity: z.number().int().min(1).max(BUSINESS_MAX_JARS),
  /** How many of those jars are newly purchased; 0 is a refill-only order. */
  newJars: z.number().int().min(0).max(BUSINESS_MAX_JARS),
  /** The new jar price the customer was shown; the server refuses the order if it has changed. */
  newJarPricePaise: z.number().int().positive().optional(),
  /** The water price per jar the customer was shown; the server refuses the order if it differs from the real price. */
  unitPricePaise: z.number().int().positive().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** The delivery day the customer confirmed; the database re-checks it. */
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** Pay the driver at the door, pay online after the order is booked, or (approved businesses only) pay from the wallet. Older app versions send nothing. */
  paymentMethod: z.enum(["cod", "online", "wallet"]).default("cod"),
}).refine((o) => o.newJars <= o.quantity, { path: ["newJars"], message: "New jars cannot be more than the jars ordered" });

export type OrderInput = z.infer<typeof orderInputSchema>;
