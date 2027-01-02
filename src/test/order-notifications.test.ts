import { beforeEach, describe, expect, it, vi } from "vitest";
const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: send }));
import { notifyBookedOrder, ORDER_ALERT_EMAIL } from "@/lib/order-notifications.server";
const order = { id: "saved-id", order_number: "KB-TEST", quantity: 3, total_paise: 29700, delivery_date: "2027-01-03" };
beforeEach(() => { send.mockReset(); });
describe("booking owner emails", () => {
  it("uses the saved order, the chosen inbox and a stable key", async () => {
    send.mockResolvedValue({ sent: true });
    await notifyBookedOrder(order);
    const [templateName, recipient, options] = send.mock.calls[0]!;
    expect(templateName).toBe("new-order-alert");
    expect(recipient).toBe("mirsaqib_ali@yahoo.com");
    expect(recipient).toBe(ORDER_ALERT_EMAIL);
    expect(options.templateData).toMatchObject({ orderNumber: "KB-TEST", quantity: 3, deliveryDate: "2027-01-03", dashboardUrl: "https://kolahai.com/owner" });
    expect(options.templateData.total).toContain("297");
    expect(options.idempotencyKey).toBe("new-order-alert-saved-id");
  });
  it("does not reject a saved booking when notification sending fails", async () => {
    send.mockRejectedValue(new Error("service unavailable"));
    await expect(notifyBookedOrder(order)).resolves.toMatchObject({ sent: false });
  });
});
