import { z } from "zod";

export const addressInputSchema = z.object({
  label: z.string().trim().min(1, "Give this address a name, like Home").max(40),
  address: z.string().trim().min(5, "Enter the full address").max(300),
  landmark: z.string().trim().max(120),
});
