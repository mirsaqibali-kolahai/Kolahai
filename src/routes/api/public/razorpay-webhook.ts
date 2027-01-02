import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const entity = (key: string) => z.object({ entity: z.object({ [key]: z.string().min(1).max(64) }).passthrough() }).passthrough().optional();
const eventSchema = z.object({
  payload: z.object({ payment: entity("order_id"), order: entity("id") }).passthrough(),
}).passthrough();

// Razorpay calls this when a payment lands, including for customers who never return to the app.
// The body is never trusted: it only names an order, whose payment is then re-read from Razorpay itself.
export const Route = createFileRoute("/api/public/razorpay-webhook")({
  server: { handlers: { POST: async ({ request }) => {
    const parsed = eventSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ received: true });
    const { payment, order } = parsed.data.payload;
    const rzpOrderId = payment?.entity["order_id"] ?? order?.entity["id"];
    if (typeof rzpOrderId !== "string" || !/^order_[A-Za-z0-9]+$/.test(rzpOrderId)) return Response.json({ received: true });
    try {
      const { confirmOrderPayment, confirmWalletTopup, orderIdForRazorpayOrder, walletTopupIdForRazorpayOrder } = await import("@/lib/razorpay.server");
      // Customer orders first, exactly as before; only an id that is not an order is looked up as a wallet recharge.
      const orderId = await orderIdForRazorpayOrder(rzpOrderId);
      if (orderId) {
        await confirmOrderPayment(orderId);
        return Response.json({ received: true });
      }
      const topupId = await walletTopupIdForRazorpayOrder(rzpOrderId);
      // A repeated notice for a recharge that is already credited still answers "received".
      if (topupId) await confirmWalletTopup(topupId);
      return Response.json({ received: true });
    } catch (error) {
      // A failed read or save asks Razorpay to deliver the event again.
      console.error("Razorpay webhook failed", error instanceof Error ? error.message : "Unknown error");
      return Response.json({ received: false }, { status: 500 });
    }
  } } },
});
