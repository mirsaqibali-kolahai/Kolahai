import { beforeEach, describe, expect, it, vi } from "vitest";
const send = vi.hoisted(() => vi.fn());
vi.mock("@lovable.dev/email-js", () => ({ notifyOwner: send }));
import { notifyBookedOrder } from "@/lib/order-notifications.server";
const order = { id: "saved-id", order_number: "KB-TEST", quantity: 3, total_paise: 29700, delivery_date: "2027-01-03" };
beforeEach(() => { send.mockReset(); });
describe("booking owner emails", () => {
  it("uses the saved order and a stable key, without claiming payment received", async () => {
    send.mockResolvedValue({ sent: true, id: "email-id" });
    await notifyBookedOrder(order);
    const [notice, options] = send.mock.calls[0]!;
    expect(notice.text).toContain("297");
    expect(notice.text).toContain("not a payment confirmation");
    expect(notice.text).toContain("2027-01-03");
    expect(options.idempotencyKey).toBe("order-booked-saved-id");
    expect(notice).not.toHaveProperty("to");
  });
  it("does not reject a saved booking when notification sending fails", async () => {
    send.mockRejectedValue(new Error("service unavailable"));
    await expect(notifyBookedOrder(order)).resolves.toMatchObject({ sent: false });
  });
});
