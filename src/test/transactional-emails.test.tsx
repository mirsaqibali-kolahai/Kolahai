import { describe, expect, it } from "vitest";
import { render } from "@react-email/render";
import { BusinessApprovalEmail, template as businessApprovalTemplate } from "@/lib/email-templates/business-approval";
import { NewOrderAlertEmail, template as newOrderAlertTemplate } from "@/lib/email-templates/new-order-alert";

describe("Kolahai app emails", () => {
  it("approves a business with Kolahai-only content and an ordering link", async () => {
    const html = await render(<BusinessApprovalEmail decision="approved" />);
    expect(html).toContain("Kolahai");
    expect(html).toContain("Your business account is approved");
    expect(html).toContain("order water at business prices");
    expect(html).toContain("https://kolahai.com/business-account");
    expect(html).not.toContain("Lovable");
    expect(businessApprovalTemplate.subject({ decision: "approved" })).toBe("Your Kolahai business account is approved");
  });

  it("includes a rejection reason without any Lovable wrapper text", async () => {
    const html = await render(<BusinessApprovalEmail decision="rejected" reason="Documents incomplete" />);
    expect(html).toContain("Your Kolahai business registration was not approved");
    expect(html).toContain("Documents incomplete");
    expect(html).not.toContain("Lovable");
    expect(businessApprovalTemplate.subject({ decision: "rejected" })).toBe("Update on your Kolahai business registration");
  });

  it("sends the order alert to the chosen inbox with booking details, not payment confirmation", async () => {
    const text = await render(<NewOrderAlertEmail orderNumber="KB-TEST" quantity={3} total="₹297" deliveryDate="2027-01-03" />, { plainText: true });
    expect(text).toContain("KB-TEST");
    expect(text).toContain("3");
    expect(text).toContain("₹297");
    expect(text).toContain("2027-01-03");
    expect(text).toContain("not a payment confirmation");
    expect(text).not.toContain("Lovable");
    expect(newOrderAlertTemplate.to).toBe("mirsaqib_ali@yahoo.com");
  });
});
