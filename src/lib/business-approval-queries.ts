import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { APPROVAL_EMAIL_SUPPRESSED } from "./business-approval-email";

export type ApprovalStatus = "pending_approval" | "approved" | "rejected";

export interface BusinessRegistration {
  userId: string; customerNumber: string; businessName: string; contactName: string; email: string; phone: string; address: string;
  gstNumber: string; monthlyConsumption: number | null; status: ApprovalStatus; reason: string; decidedAt: string | null; registeredAt: string;
  /** The latest decision email, when a decision has been made. */
  notice: { id: string; status: "pending" | "sent" | "failed"; attempts: number; error: string } | null;
}

/** Whether a decision email still needs the admin's attention. */
export function emailNeedsRetry(r: Pick<BusinessRegistration, "notice">): boolean {
  return r.notice !== null && r.notice.status !== "sent" && r.notice.error !== APPROVAL_EMAIL_SUPPRESSED;
}

/** Every business registration with its approval status, for the admin (the database refuses everyone else). Waiting ones come first. */
export const businessApprovalsQuery = queryOptions({
  queryKey: ["business-approvals"],
  queryFn: async (): Promise<BusinessRegistration[]> => {
    const { data, error } = await supabase.rpc("list_business_approvals");
    if (error) throw error;
    return data.map((r) => ({
      userId: r.user_id, customerNumber: r.customer_number, businessName: r.business_name, contactName: r.contact_name, email: r.email, phone: r.phone,
      address: r.address, gstNumber: r.gst_number, monthlyConsumption: (r.monthly_consumption as number | null) ?? null,
      status: r.approval_status === "approved" ? "approved" : r.approval_status === "rejected" ? "rejected" : "pending_approval",
      reason: r.approval_reason, decidedAt: (r.decided_at as string | null) ?? null, registeredAt: r.registered_at,
      notice: (r.notification_id as string | null) ? { id: r.notification_id, status: r.notification_status === "sent" ? "sent" : r.notification_status === "failed" ? "failed" : "pending", attempts: (r.notification_attempts as number | null) ?? 0, error: (r.notification_error as string | null) ?? "" } : null,
    }));
  },
});
