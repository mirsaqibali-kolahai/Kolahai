import { z } from "zod";
export const emailPasswordSchema = z.object({
  email: z.email("Enter a valid email address").trim().max(254),
  password: z.string().min(8, "Use at least 8 characters").max(72),
});
export const resetPasswordSchema = z.object({
  password: z.string().min(8, "Use at least 8 characters").max(72),
  confirmation: z.string(),
}).refine((data) => data.password === data.confirmation, { message: "Passwords must match", path: ["confirmation"] });
