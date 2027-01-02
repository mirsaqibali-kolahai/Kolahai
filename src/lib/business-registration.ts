import { z } from "zod";
import { customerProfileSchema } from "./profile-schema";
import { emailPasswordSchema } from "./auth-schema";

export const businessDetailsSchema = customerProfileSchema.refine((v) => v.customerType === "business", "Choose a business account");
export const businessRegistrationSchema = z.object({
  details: businessDetailsSchema,
  credentials: emailPasswordSchema,
});

// Signup metadata is untrusted form input, never approval or role authority.
export function registrationDetails(metadata: Record<string, unknown>) {
  const result = businessDetailsSchema.safeParse(metadata["kolahai_business_registration"]);
  return result.success ? result.data : null;
}

export function businessStatus(status: string | null) {
  if (status === "approved") return { title: "Business account approved", text: "Your business has been approved. Business ordering and wallet screens are coming in Stage 2." };
  if (status === "rejected") return { title: "Business registration rejected", text: "Your application was not approved. Contact Kolahai Blu support if you need help." };
  return { title: "Waiting for approval", text: "Your business registration has been submitted. The Kolahai Blu team will review your details before you can place business orders." };
}