import { z } from "zod";

export const customerProfileSchema = z
  .object({
    customerType: z.enum(["residential", "business"]),
    customerName: z.string().trim().max(80).default(""),
    businessName: z.string().trim().max(120).default(""),
    contactName: z.string().trim().max(80).default(""),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number"),
    address: z.string().trim().min(5, "Enter the full delivery address").max(300),
    landmark: z.string().trim().max(120).default(""),
  })
  .superRefine((value, context) => {
    if (value.customerType === "residential" && value.customerName.length < 2) {
      context.addIssue({ code: "custom", path: ["customerName"], message: "Enter the customer name" });
    }
    if (value.customerType === "business" && value.businessName.length < 2) {
      context.addIssue({ code: "custom", path: ["businessName"], message: "Enter the business, shop, hotel or office name" });
    }
    if (value.customerType === "business" && value.contactName.length < 2) {
      context.addIssue({ code: "custom", path: ["contactName"], message: "Enter the contact person's name" });
    }
  });

export type CustomerProfileInput = z.infer<typeof customerProfileSchema>;
