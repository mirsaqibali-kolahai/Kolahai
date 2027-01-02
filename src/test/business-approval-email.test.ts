import { beforeEach, describe, expect, it, vi } from "vitest";
const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: send }));
import { sendBusinessApprovalEmail } from "@/lib/business-approval-email.server";
import { APPROVAL_EMAIL_SUPPRESSED } from "@/lib/business-approval-email";

beforeEach(() => { send.mockReset(); });

describe("business decision emails", () => {
  it("sends the approval through the Kolahai template with a stable key", async () => {
    send.mockResolvedValue({ sent: true });
    await expect(sendBusinessApprovalEmail({ to: "business@example.com", decision: "approved", reason: "", idempotencyKey: "business-approval-audit-1" })).resolves.toEqual({ sent: true });
    expect(send).toHaveBeenCalledWith("business-approval", "business@example.com", {
      templateData: { decision: "approved", reason: "" },
      idempotencyKey: "business-approval-audit-1",
    });
  });

  it("includes the rejection reason and treats suppression as final", async () => {
    send.mockResolvedValue({ sent: false, reason: "recipient_suppressed" });
    await expect(sendBusinessApprovalEmail({ to: "business@example.com", decision: "rejected", reason: "Documents incomplete", idempotencyKey: "business-approval-audit-2" })).resolves.toEqual({ sent: false, error: APPROVAL_EMAIL_SUPPRESSED });
    expect(send).toHaveBeenCalledWith("business-approval", "business@example.com", {
      templateData: { decision: "rejected", reason: "Documents incomplete" },
      idempotencyKey: "business-approval-audit-2",
    });
  });
});
