import { sendTemplateEmail } from "@/lib/email-templates/send-email";
import { formatRupees } from "./pricing";

export const ORDER_ALERT_EMAIL = "mirsaqib_ali@yahoo.com";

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
    return await sendTemplateEmail("new-order-alert", ORDER_ALERT_EMAIL, {
      templateData: {
        orderNumber: order.order_number,
        quantity: order.quantity,
        total: formatRupees(order.total_paise),
        deliveryDate: order.delivery_date ?? "Not scheduled",
        dashboardUrl: "https://kolahai.com/owner",
      },
      idempotencyKey: `new-order-alert-${order.id}`,
    });
  } catch {
    console.error("Order notification unavailable; the order remains booked.");
    return { sent: false as const, reason: "unexpected_error", message: "Order notification unavailable." };
  }
}
