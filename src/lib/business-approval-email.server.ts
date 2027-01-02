import { supabaseAdmin } from "@/integrations/supabase/client.server";

export interface ApprovalEmail { to: string; decision: "approved" | "rejected"; reason: string; idempotencyKey: string }

/**
 * Sends the decision email to the customer. No verified sender for customer email is connected yet
 * (owner's decision, 2 Jan 2027: configure one before onboarding real business customers), so every attempt
 * is reported as not sent and stays in the queue for "Retry email". Connect the sender here and nowhere else.
 */
export async function sendBusinessApprovalEmail(_email: ApprovalEmail): Promise<{ sent: true } | { sent: false; error: string }> {
  return { sent: false, error: "Customer email sender is not configured yet." };
}

/** Tries to deliver one queued decision email and records the attempt. A failure never changes the decision itself. */
export async function deliverApprovalNotification(notificationId: string): Promise<{ status: "sent" | "failed"; error: string }> {
  const { data: notice, error } = await supabaseAdmin.from("business_approval_notifications").select("id,audit_id,recipient_email,decision,reason,status").eq("id", notificationId).maybeSingle();
  if (error || !notice) throw new Error(`Reading approval email ${notificationId} failed`);
  if (notice.status === "sent") return { status: "sent", error: "" };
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
