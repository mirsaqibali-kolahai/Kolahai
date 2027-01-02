import { EmailAPIError } from "@lovable.dev/email-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";
import { APPROVAL_EMAIL_SUPPRESSED } from "./business-approval-email";

export interface ApprovalEmail { to: string; decision: "approved" | "rejected"; reason: string; idempotencyKey: string }

/** Sends the Kolahai decision email to the customer. */
export async function sendBusinessApprovalEmail(email: ApprovalEmail): Promise<{ sent: true } | { sent: false; error: string }> {
  try {
    const result = await sendTemplateEmail("business-approval", email.to, {
      templateData: { decision: email.decision, reason: email.reason },
      idempotencyKey: email.idempotencyKey,
    });
    if (result.sent) return { sent: true };
    if (result.reason === "recipient_suppressed") return { sent: false, error: APPROVAL_EMAIL_SUPPRESSED };
    return { sent: false, error: "The email is not ready to send yet." };
  } catch (error) {
    if (error instanceof EmailAPIError && error.status === 429) {
      return { sent: false, error: "The email service is busy right now. Please retry later." };
    }
    throw error;
  }
}

/** Tries to deliver one queued decision email and records the attempt. A failure never changes the decision itself. */
export async function deliverApprovalNotification(notificationId: string): Promise<{ status: "sent" | "failed"; error: string }> {
  const { data: notice, error } = await supabaseAdmin.from("business_approval_notifications").select("id,audit_id,recipient_email,decision,reason,status,last_error").eq("id", notificationId).maybeSingle();
  if (error || !notice) throw new Error(`Reading approval email ${notificationId} failed`);
  if (notice.status === "sent") return { status: "sent", error: "" };
  if (notice.status === "failed" && notice.last_error === APPROVAL_EMAIL_SUPPRESSED) return { status: "failed", error: APPROVAL_EMAIL_SUPPRESSED };
  let outcome: { sent: true } | { sent: false; error: string };
  try {
    outcome = notice.recipient_email
      ? await sendBusinessApprovalEmail({ to: notice.recipient_email, decision: notice.decision === "approved" ? "approved" : "rejected", reason: notice.reason, idempotencyKey: `business-approval-${notice.audit_id}` })
      : { sent: false, error: "The customer has no email address." };
  } catch (e) {
    outcome = { sent: false, error: e instanceof Error ? e.message : "The email could not be sent." };
  }
  const failure = outcome.sent ? "" : outcome.error;
  const { data: recorded, error: recordError } = await supabaseAdmin.rpc("record_business_approval_email_result", {
    _notification_id: notificationId, _status: outcome.sent ? "sent" : "failed", _error: failure,
  });
  if (recordError) throw new Error(`Recording approval email ${notificationId} failed: ${recordError.message}`);
  return { status: recorded === "sent" ? "sent" : "failed", error: recorded === "sent" ? "" : failure };
}
