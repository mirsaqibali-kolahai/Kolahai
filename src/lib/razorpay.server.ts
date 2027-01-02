import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { CheckoutDetails } from "./payments";
import type { WalletCredit, WalletTopupCheckout } from "./wallet";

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
interface RzpPayment { id: string; amount: number; status: string; currency?: string }
interface RzpList<T> { items: T[] }

export type PaymentOutcome = "paid" | "pending" | "unknown";

const PAYMENT_COLUMNS = "id,order_number,customer_name,phone,total_paise,status,payment_status,razorpay_order_id,razorpay_payment_id";

async function readOrder(orderId: string) {
  const { data, error } = await supabaseAdmin.from("orders").select(PAYMENT_COLUMNS).eq("id", orderId).maybeSingle();
  if (error) throw new Error(`Reading order ${orderId} failed: ${error.message}`);
  return data;
}

/**
 * The captured Razorpay payment that settles exactly `amountPaise` in Indian rupees, or null.
 * Money in any other currency is never accepted, for orders or wallet recharges.
 */
async function capturedPaymentId(rzp: RzpOrder, amountPaise: number): Promise<string | null> {
  if (rzp.currency !== "INR" || rzp.amount !== amountPaise) return null;
  if (rzp.status === "paid" && rzp.amount_paid === amountPaise) {
    const payments = await razorpay<RzpList<RzpPayment>>(`orders/${rzp.id}/payments`);
    return payments.items.find((p) => p.status === "captured" && p.currency === "INR")?.id ?? null;
  }
  if (rzp.status === "attempted") {
    // Accounts set to manual capture leave the payment authorised; capture exactly the expected amount.
    const payments = await razorpay<RzpList<RzpPayment>>(`orders/${rzp.id}/payments`);
    const authorized = payments.items.find((p) => p.status === "authorized" && p.amount === amountPaise && p.currency === "INR");
    if (authorized) {
      const captured = await razorpay<RzpPayment>(`payments/${authorized.id}/capture`, { method: "POST", body: { amount: amountPaise, currency: "INR" } });
      if (captured.status === "captured" && captured.amount === amountPaise && captured.currency === "INR") return captured.id;
    }
  }
  return null;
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
  const paymentId = await capturedPaymentId(rzp, order.total_paise);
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

/** How long one refund request keeps its claim on an order while it talks to Razorpay. */
const REFUND_CLAIM_MS = 2 * 60_000;

/**
 * Sends the money back for a paid order that was cancelled. Safe to repeat: an existing refund is never sent twice.
 * Two requests at the same moment cannot both reach Razorpay: only the one that claims the order continues.
 */
export async function refundOrderPayment(orderId: string): Promise<"refunded" | "nothing_due"> {
  const order = await readOrder(orderId);
  if (!order || order.payment_status !== "refund_due" || !order.razorpay_payment_id) return order?.payment_status === "refunded" ? "refunded" : "nothing_due";
  const staleBefore = new Date(Date.now() - REFUND_CLAIM_MS).toISOString();
  const { data: claimed, error: claimError } = await supabaseAdmin.from("orders")
    .update({ refund_claimed_at: new Date().toISOString() })
    .eq("id", orderId).eq("payment_status", "refund_due")
    .or(`refund_claimed_at.is.null,refund_claimed_at.lt.${staleBefore}`)
    .select("id");
  if (claimError) throw new Error(`Claiming the refund for ${orderId} failed: ${claimError.message}`);
  // Another request is sending this refund right now; it will record the result.
  if (claimed.length === 0) return "nothing_due";
  try {
    const existing = await razorpay<RzpList<{ id: string }>>(`payments/${order.razorpay_payment_id}/refunds`);
    if (existing.items.length === 0) {
      await razorpay(`payments/${order.razorpay_payment_id}/refund`, { method: "POST", body: { amount: order.total_paise, notes: { orderNumber: order.order_number } } });
    }
    const { error } = await supabaseAdmin.from("orders").update({ payment_status: "refunded", refunded_at: new Date().toISOString(), refund_claimed_at: null }).eq("id", orderId).eq("payment_status", "refund_due");
    if (error) throw new Error(`Recording the refund for ${orderId} failed: ${error.message}`);
    return "refunded";
  } catch (e) {
    // Let the next attempt start straight away; it checks Razorpay for an existing refund before sending anything.
    await supabaseAdmin.from("orders").update({ refund_claimed_at: null }).eq("id", orderId).eq("payment_status", "refund_due").then(() => undefined, () => undefined);
    throw e;
  }
}

/** Our order for a Razorpay order id, for the webhook; null when the id is not ours. */
export async function orderIdForRazorpayOrder(rzpOrderId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.from("orders").select("id").eq("razorpay_order_id", rzpOrderId).maybeSingle();
  if (error) throw new Error(`Looking up Razorpay order failed: ${error.message}`);
  return data?.id ?? null;
}

/** Opens a Razorpay order for one wallet recharge and records it. The caller has already checked the account is an approved business; the database checks again. */
export async function openWalletTopup(userId: string, amountPaise: number, contact: { name: string; phone: string }): Promise<{ ok: true; checkout: WalletTopupCheckout } | { ok: false; error: string }> {
  const { keyId } = razorpayEnv();
  const rzp = await razorpay<RzpOrder>("orders", {
    method: "POST",
    body: { amount: amountPaise, currency: "INR", receipt: `wallet-${crypto.randomUUID().slice(0, 24)}`, notes: { kind: "wallet_topup", userId } },
  });
  if (rzp.currency !== "INR" || rzp.amount !== amountPaise) throw new Error("Razorpay returned a different recharge amount");
  const { data: topupId, error } = await supabaseAdmin.rpc("register_wallet_topup", { _user_id: userId, _amount_paise: amountPaise, _razorpay_order_id: rzp.id });
  if (error?.message.includes("BUSINESS_NOT_APPROVED")) return { ok: false, error: "Wallet recharge is available to approved business accounts only." };
  if (error?.message.includes("TOPUP_AMOUNT_INVALID")) return { ok: false, error: "Choose an amount between ₹100 and ₹50,000." };
  if (error || !topupId) throw new Error(`Recording the wallet recharge failed: ${error?.message ?? "no id"}`);
  return { ok: true, checkout: { topupId, keyId, rzpOrderId: rzp.id, amount: rzp.amount, currency: rzp.currency, name: contact.name, phone: contact.phone } };
}

/**
 * The only code that credits a wallet recharge. Like order payments, it trusts neither the browser nor a webhook body:
 * it re-reads the Razorpay order and credits only a captured rupee payment for the exact recharge amount.
 * The database credits each payment once; a repeat is reported as already processed.
 */
export async function confirmWalletTopup(topupId: string): Promise<WalletCredit | "pending" | "unknown"> {
  const { data: topup, error } = await supabaseAdmin.from("wallet_topups").select("id,amount_paise,currency,razorpay_order_id").eq("id", topupId).maybeSingle();
  if (error) throw new Error(`Reading wallet recharge ${topupId} failed: ${error.message}`);
  if (!topup) return "unknown";
  if (topup.currency !== "INR") return "pending";
  const rzp = await razorpay<RzpOrder>(`orders/${topup.razorpay_order_id}`);
  const paymentId = await capturedPaymentId(rzp, topup.amount_paise);
  if (!paymentId) return "pending";
  const { data: credit, error: creditError } = await supabaseAdmin.rpc("confirm_wallet_topup_atomic", {
    _topup_id: topup.id, _razorpay_payment_id: paymentId, _razorpay_order_id: rzp.id, _amount_paise: topup.amount_paise,
  });
  // A mismatch here is a financial consistency error and must be seen, never swallowed.
  if (creditError) throw new Error(`Crediting wallet recharge ${topupId} failed: ${creditError.message}`);
  const result = credit as { credited?: unknown; alreadyProcessed?: unknown; balancePaise?: unknown } | null;
  if (!result || typeof result.credited !== "boolean" || typeof result.alreadyProcessed !== "boolean" || typeof result.balancePaise !== "number") {
    throw new Error(`Crediting wallet recharge ${topupId} returned an unexpected result`);
  }
  return { credited: result.credited, alreadyProcessed: result.alreadyProcessed, balancePaise: result.balancePaise };
}

/** Our wallet recharge for a Razorpay order id, for the webhook; null when the id is not a recharge. */
export async function walletTopupIdForRazorpayOrder(rzpOrderId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.from("wallet_topups").select("id").eq("razorpay_order_id", rzpOrderId).maybeSingle();
  if (error) throw new Error(`Looking up wallet recharge failed: ${error.message}`);
  return data?.id ?? null;
}
