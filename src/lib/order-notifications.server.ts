import { notifyOwner } from "@lovable.dev/email-js";
import { formatRupees } from "./pricing";

export interface BookedOrderNotice {
  id: string;
  order_number: string;
  delivery_date: string | null;
  quantity: number;
  total_paise: number;
}

/** Best-effort owner notice: email failure must never turn a saved order into a failed booking. */
export async function notifyBookedOrder(order: BookedOrderNotice) {
  try {
    return await notifyOwner({
      subject: `New Kolahai order — ${order.order_number}`,
      text: `A new order has been booked.\nOrder: ${order.order_number}\nJars: ${order.quantity}\nOrder total: ${formatRupees(order.total_paise)}\nDelivery date: ${order.delivery_date ?? "Not scheduled"}\nThis is a booking alert, not a payment confirmation.\nOpen the admin dashboard for customer and payment details: https://kolahai.com/owner`,
    }, { apiKey: process.env["LOVABLE_API_KEY"], idempotencyKey: `order-booked-${order.id}` });
  } catch {
    console.error("Order notification unavailable; the order remains booked.");
    return { sent: false as const, reason: "unexpected_error", message: "Order notification unavailable." };
  }
}
