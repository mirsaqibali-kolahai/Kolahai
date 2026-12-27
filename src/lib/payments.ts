import type { Tables } from "@/integrations/supabase/types";

/** How the customer chose to pay at checkout. */
export type PaymentMethod = "cod" | "online";

/** Non-personal measurement data returned only after the saved order is confirmed paid. */
export interface VerifiedPayment {
  orderId: string;
  value: number;
  currency: "INR";
  paidAt: string;
}

/** What the browser needs to open the Razorpay payment sheet for one order. */
export interface CheckoutDetails { keyId: string; rzpOrderId: string; amount: number; currency: string; name: string; phone: string; orderNumber: string }

type PaymentFields = Pick<Tables<"orders">, "total_paise" | "status" | "payment_status">;

/** Money the driver still has to collect at the door: nothing once the order is paid online (or refunded). */
export function amountDuePaise(o: Pick<PaymentFields, "total_paise" | "payment_status">): number {
  return o.payment_status === "unpaid" ? o.total_paise : 0;
}

/** Online payment is offered only before the order leaves with a driver, so nobody pays twice at the door. */
export function canPayOnline(o: Pick<PaymentFields, "status" | "payment_status">): boolean {
  return o.status === "placed" && o.payment_status === "unpaid";
}

/** The payment line shown on an order to customers, drivers and the admin. */
export function paymentLabel(o: Pick<PaymentFields, "status" | "payment_status">): string {
  if (o.payment_status === "paid") return "Paid online";
  if (o.payment_status === "refund_due") return "Paid online · refund due";
  if (o.payment_status === "refunded") return "Refunded";
  return o.status === "delivered" ? "Paid to driver" : "Pay the driver";
}
