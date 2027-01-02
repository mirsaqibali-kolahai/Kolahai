import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { customerProfileSchema } from "./profile-schema";
import { registrationDetails } from "./business-registration";

export const completeBusinessRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roles, error: roleError } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    if (roleError || roles?.length) return { ok: false as const, error: "Only customer accounts can register a business." };
    const { data, error: authError } = await context.supabase.auth.getUser();
    if (authError || data.user?.id !== context.userId || !data.user.email_confirmed_at) return { ok: false as const, error: "Verify your email before completing registration." };
    const details = registrationDetails(data.user.user_metadata);
    if (!details) return { ok: false as const, error: "Business details are missing. Please complete your customer profile." };
    const { error } = await context.supabase.from("profiles").update({
      customer_type: "business", business_name: details.businessName,
      contact_name: details.contactName, phone: details.phone, address: details.address,
      landmark: details.landmark, gst_number: details.gstNumber ?? "",
      monthly_consumption: details.monthlyConsumption ?? null,
    }).eq("user_id", context.userId).is("customer_type", null);
    // The existing database trigger assigns pending approval. Repeated calls cannot overwrite a profile.
    if (error) return { ok: false as const, error: "Couldn't save your registration. Please try again." };
    return { ok: true as const };
  });

export const saveCustomerProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => customerProfileSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: roles, error: rolesError } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (rolesError || (roles ?? []).some((row) => row.role === "admin" || row.role === "driver")) {
      return { ok: false as const, error: "Only customer accounts can edit this profile." };
    }
    const { error } = await context.supabase
      .from("profiles")
      .update({
        customer_type: data.customerType,
        customer_name: data.customerName,
        business_name: data.businessName,
        contact_name: data.contactName,
        phone: data.phone,
        address: data.address,
        landmark: data.landmark,
        // Only business accounts carry these; a form that does not send them leaves the saved values alone.
        ...(data.customerType === "business" && data.gstNumber !== undefined ? { gst_number: data.gstNumber } : {}),
        ...(data.customerType === "business" && data.monthlyConsumption !== undefined ? { monthly_consumption: data.monthlyConsumption } : {}),
      })
      .eq("user_id", context.userId);
    if (error) {
      console.error("Saving customer profile failed", error);
      return { ok: false as const, error: "We couldn't save your profile. Please try again." };
    }
    return { ok: true as const };
  });

const authorizeDriverSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(254),
  password: z.union([z.string().min(8, "Use at least 8 characters").max(72), z.literal("")]),
});

export const authorizeDriver = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => authorizeDriverSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !isAdmin) return { ok: false as const, error: "Only the admin can authorize drivers." };

    let accountCreated = false;
    if (data.password) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin.auth.admin.createUser({
        email: data.email,
        password: data.password,
        email_confirm: true,
      });
      if (error) {
        if (!/already|registered|exists/i.test(error.message)) {
          console.error("Creating driver account failed", error);
          return { ok: false as const, error: "We couldn't create the driver login. Try a different password." };
        }
      } else {
        accountCreated = true;
      }
    }

    const { error } = await context.supabase.rpc("add_driver", { _email: data.email });
    if (error) {
      console.error("Authorizing driver failed", error);
      return { ok: false as const, error: "We couldn't authorize this driver. Please try again." };
    }
    return {
      ok: true as const,
      message: accountCreated
        ? "Driver login created and authorized. Share the temporary password privately."
        : "Driver email authorized. Their existing password is unchanged.",
    };
  });
