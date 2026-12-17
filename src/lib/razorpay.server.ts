import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { CheckoutDetails } from "./payments";

// Razorpay is reached only through the connector gateway; the key secret never reaches this app.
const GATEWAY_URL = "https://connector-gateway.lovable.dev/razorpay";

function razorpayEnv() {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["RAZORPAY_CONNECTION_KEY"];
  const keyId = process.env["RAZORPAY_CONNECTION_KEY_ID"];
  if (!lovableKey || !connectionKey || !keyId) throw new Error("Razorpay is not connected");
  return { lovableKey, connectionKey, keyId };
}

async function razorpay<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { lovableKey, connectionKey } = razorpayEnv();
  const response = await fetch(`${GATEWAY_URL}/${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": connectionKey, "Content-Type": "application/json" },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  if (!response.ok) throw new Error(`Razorpay ${path} failed [${response.status}]: ${await response.text()}`);
  return (await response.json()) as T;
}

interface RzpOrder { id: string; amount: number; amount_paid: number; currency: string; status: "created" | "attempted" | "paid" }
interface RzpPayment { id: string; amount: number; status: string }
interface RzpList<T> { items: T[] }

export type PaymentOutcome = "paid" | "pending" | "unknown";

const PAYMENT_COLUMNS = "id,order_number,customer_name,phone,total_paise,status,payment_status,razorpay_order_id,razorpay_payment_id";

async function readOrder(orderId: string) {
  const { data, error } = await supabaseAdmin.from("orders").select(PAYMENT_COLUMNS).eq("id", orderId).maybeSingle();
  if (error) throw new Error(`Reading order ${orderId} failed: ${error.message}`);
  return data;
}

/**
 * The only code that marks an order paid. It never trusts the browser or a webhook body:
 * it re-reads the Razorpay order and records the payment only when the full order total was captured.
 */
export async function confirmOrderPayment(orderId: string): Promise<PaymentOutcome> {
  const order = await readOrder(orderId);
  if (!order) return "unknown";
  if (order.payment_status !== "unpaid") return "paid";
  if (!order.razorpay_order_id) return "pending";
  const rzp = await razorpay<RzpOrder>(`orders/${order.razorpay_order_id}`);
  let paymentId: string | null = null;
  if (rzp.status === "paid" && rzp.amount_paid === order.total_paise) {
    const payments = await razorpay<RzpList<RzpPayment>>(`orders/${rzp.id}/payments`);
    paymentId = payments.items.find((p) => p.status === "captured")?.id ?? null;
  } else if (rzp.status === "attempted") {
    // Accounts set to manual capture leave the payment authorised; capture exactly the order total.
    const payments = await razorpay<RzpList<RzpPayment>>(`orders/${rzp.id}/payments`);
    const authorized = payments.items.find((p) => p.status === "authorized" && p.amount === order.total_paise);
    if (authorized) {
      const captured = await razorpay<RzpPayment>(`payments/${authorized.id}/capture`, { method: "POST", body: { amount: order.total_paise, currency: "INR" } });
      if (captured.status === "captured" && captured.amount === order.total_paise) paymentId = captured.id;
    }
  }
  if (!paymentId) return "pending";
  // Conditional update: repeated webhooks and browser confirmations record the payment once.
  const { data: updated, error } = await supabaseAdmin
    .from("orders")
    .update({ payment_status: "paid", payment_method: "online", razorpay_payment_id: paymentId, paid_at: new Date().toISOString() })
    .eq("id", orderId)
    .eq("payment_status", "unpaid")
    .select("payment_status");
  if (error) throw new Error(`Recording the payment for ${orderId} failed: ${error.message}`);
  // Money that arrived after the order was cancelled is flagged by the database and goes straight back.
  if (updated[0]?.payment_status === "refund_due") {
    await refundOrderPayment(orderId).catch((e: unknown) => console.error("Refund after late payment failed", e instanceof Error ? e.message : e));
  }
  return "paid";
}

/** Creates (or reuses) the Razorpay order for an unpaid order; the amount is the total saved on the order, never a browser value. */
export async function openOrderPayment(orderId: string): Promise<{ ok: true; checkout: CheckoutDetails } | { ok: false; paid: boolean; error: string }> {
  const order = await readOrder(orderId);
  if (!order) return { ok: false, paid: false, error: "We couldn't find this order." };
  if (order.payment_status !== "unpaid") return { ok: false, paid: true, error: "This order is already paid." };
  if (order.status !== "placed") return { ok: false, paid: false, error: "This order can no longer be paid online. Please pay the driver at your door." };
  const { keyId } = razorpayEnv();
  let rzp: RzpOrder | null = null;
  if (order.razorpay_order_id) {
    const existing = await razorpay<RzpOrder>(`orders/${order.razorpay_order_id}`);
    if (existing.status === "paid" || existing.status === "attempted") {
      // The customer may have paid without returning to the app.
      if ((await confirmOrderPayment(orderId)) === "paid") return { ok: false, paid: true, error: "This order is already paid." };
    }
    if (existing.status !== "paid" && existing.amount === order.total_paise) rzp = existing;
  }
  if (!rzp) {
    rzp = await razorpay<RzpOrder>("orders", {
      method: "POST",
      body: { amount: order.total_paise, currency: "INR", receipt: order.order_number, notes: { orderId: order.id, orderNumber: order.order_number } },
    });
    const { data: saved, error } = await supabaseAdmin.from("orders").update({ razorpay_order_id: rzp.id }).eq("id", orderId).eq("payment_status", "unpaid").eq("status", "placed").select("id");
    if (error || saved.length === 0) return { ok: false, paid: false, error: "This order changed. Please refresh and try again." };
  }
  return { ok: true, checkout: { keyId, rzpOrderId: rzp.id, amount: rzp.amount, currency: rzp.currency, name: order.customer_name, phone: order.phone, orderNumber: order.order_number } };
}

/** Sends the money back for a paid order that was cancelled. Safe to repeat: an existing refund is never sent twice. */
export async function refundOrderPayment(orderId: string): Promise<"refunded" | "nothing_due"> {
  const order = await readOrder(orderId);
  if (!order || order.payment_status !== "refund_due" || !order.razorpay_payment_id) return order?.payment_status === "refunded" ? "refunded" : "nothing_due";
  const existing = await razorpay<RzpList<{ id: string }>>(`payments/${order.razorpay_payment_id}/refunds`);
  if (existing.items.length === 0) {
    await razorpay(`payments/${order.razorpay_payment_id}/refund`, { method: "POST", body: { amount: order.total_paise, notes: { orderNumber: order.order_number } } });
  }
  const { error } = await supabaseAdmin.from("orders").update({ payment_status: "refunded", refunded_at: new Date().toISOString() }).eq("id", orderId).eq("payment_status", "refund_due");
  if (error) throw new Error(`Recording the refund for ${orderId} failed: ${error.message}`);
  return "refunded";
}

/** Our order for a Razorpay order id, for the webhook; null when the id is not ours. */
export async function orderIdForRazorpayOrder(rzpOrderId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.from("orders").select("id").eq("razorpay_order_id", rzpOrderId).maybeSingle();
  if (error) throw new Error(`Looking up Razorpay order failed: ${error.message}`);
  return data?.id ?? null;
}
