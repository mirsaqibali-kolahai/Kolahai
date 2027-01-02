import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type DecisionResult = { ok: true; emailSent: boolean; emailError: string } | { ok: false; error: string };

const decisionSchema = z.object({
  userId: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
  /** Optional; shown to the admin later and sent to the customer with a rejection. */
  reason: z.string().trim().max(300).default(""),
});

/** Accepts or rejects a business registration. The database checks that the caller is the admin and writes the history. */
export const decideBusinessAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => decisionSchema.parse(d))
  .handler(async ({ data, context }): Promise<DecisionResult> => {
    // Called as the signed-in user, so the approval function itself decides whether this person is the admin.
    const { data: decided, error } = await context.supabase.rpc("decide_business_approval", { _user_id: data.userId, _decision: data.decision, _reason: data.reason });
    if (error) {
      if (error.message.includes("ADMIN_ONLY")) return { ok: false, error: "Only the admin can decide business registrations." };
      if (error.message.includes("ALREADY_DECIDED")) return { ok: false, error: "This registration already has that decision. Refresh the list." };
      if (error.message.includes("BUSINESS_PROFILE_NOT_FOUND")) return { ok: false, error: "This is no longer a business registration. Refresh the list." };
      console.error("decideBusinessAccount failed", error.message);
      return { ok: false, error: "The decision could not be saved. Please try again." };
    }
    const notificationId = (decided as { notificationId?: unknown } | null)?.notificationId;
    if (typeof notificationId !== "string") return { ok: true, emailSent: false, emailError: "The decision email was not queued." };
    // The decision is saved; the email is tried afterwards and a failure only marks the email for retry.
    try {
      const { deliverApprovalNotification } = await import("./business-approval-email.server");
      const email = await deliverApprovalNotification(notificationId);
      return { ok: true, emailSent: email.status === "sent", emailError: email.error };
    } catch (e) {
      console.error("Approval email failed", e instanceof Error ? e.message : e);
      return { ok: true, emailSent: false, emailError: "The email could not be sent. Use Retry email." };
    }
  });

/** Tries a failed or waiting decision email again. Admin only. */
export const retryBusinessApprovalEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ notificationId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; sent: boolean; error: string }> => {
    const { data: isAdmin, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error || !isAdmin) return { ok: false, sent: false, error: "Only the admin can resend decision emails." };
    try {
      const { deliverApprovalNotification } = await import("./business-approval-email.server");
      const email = await deliverApprovalNotification(data.notificationId);
      return { ok: true, sent: email.status === "sent", error: email.error };
    } catch (e) {
      console.error("retryBusinessApprovalEmail failed", e instanceof Error ? e.message : e);
      return { ok: false, sent: false, error: "The email could not be sent. Please try again." };
    }
  });
