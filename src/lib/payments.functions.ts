import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CheckoutDetails, VerifiedPayment } from "./payments";

const orderRef = z.object({ orderId: z.string().uuid() });

type StartResult = { ok: true; checkout: CheckoutDetails } | { ok: false; paid: boolean; error: string };
type ConfirmResult = { paid: boolean; confirmation?: VerifiedPayment };

const UNAVAILABLE = "Online payment isn't available right now. You can pay the driver at your door.";

/** Opens an online payment for one of the caller's own unpaid orders. */
export const startOnlinePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderRef.parse(d))
  .handler(async ({ data, context }): Promise<StartResult> => {
    // Read as the caller: only the customer who placed the order can pay for it.
    const { data: own, error } = await context.supabase.from("orders").select("id").eq("id", data.orderId).eq("customer_id", context.userId).maybeSingle();
    if (error || !own) return { ok: false, paid: false, error: "We couldn't find this order." };
    try {
      const { openOrderPayment } = await import("./razorpay.server");
      return await openOrderPayment(own.id);
    } catch (e) {
      console.error("startOnlinePayment failed", e instanceof Error ? e.message : e);
      return { ok: false, paid: false, error: UNAVAILABLE };
    }
  });

/** Checks with Razorpay whether one of the caller's own orders has been paid, and records it if so. */
export const confirmOnlinePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderRef.parse(d))
  .handler(async ({ data, context }): Promise<ConfirmResult> => {
    const { data: own, error } = await context.supabase.from("orders").select("id").eq("id", data.orderId).eq("customer_id", context.userId).maybeSingle();
    if (error || !own) return { paid: false };
    try {
      const { confirmOrderPayment } = await import("./razorpay.server");
      if ((await confirmOrderPayment(own.id)) !== "paid") return { paid: false };
      // Meta receives only this server-confirmed amount, never a total supplied by the browser.
      const { data: paidOrder, error: paidError } = await context.supabase.from("orders").select("id,total_paise,payment_status,paid_at").eq("id", own.id).eq("customer_id", context.userId).maybeSingle();
      if (paidError || !paidOrder || paidOrder.payment_status !== "paid" || !paidOrder.paid_at) return { paid: true };
      return { paid: true, confirmation: { orderId: paidOrder.id, value: paidOrder.total_paise / 100, currency: "INR", paidAt: paidOrder.paid_at } };
    } catch (e) {
      console.error("confirmOnlinePayment failed", e instanceof Error ? e.message : e);
      return { paid: false };
    }
  });

/** Returns the money for a cancelled paid order. Only an order the caller may see, and only when the database says a refund is due. */
export const refundCancelledOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderRef.parse(d))
  .handler(async ({ data, context }): Promise<{ refunded: boolean }> => {
    const { data: visible, error } = await context.supabase.from("orders").select("id,payment_status").eq("id", data.orderId).maybeSingle();
    if (error || !visible) return { refunded: false };
    if (visible.payment_status !== "refund_due") return { refunded: visible.payment_status === "refunded" };
    try {
      const { refundOrderPayment } = await import("./razorpay.server");
      return { refunded: (await refundOrderPayment(visible.id)) === "refunded" };
    } catch (e) {
      console.error("refundCancelledOrder failed", e instanceof Error ? e.message : e);
      return { refunded: false };
    }
  });


/** Admin payment check: asks Razorpay again whether an order has been paid, through the same confirmation every other path uses. */
export const adminCheckPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderRef.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; paid: boolean }> => {
    const { data: isAdmin, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error || !isAdmin) throw new Error("Only the owner can check payments.");
    try {
      const { confirmOrderPayment } = await import("./razorpay.server");
      return { ok: true, paid: (await confirmOrderPayment(data.orderId)) === "paid" };
    } catch (e) {
      console.error("adminCheckPayment failed", e instanceof Error ? e.message : e);
      return { ok: false, paid: false };
    }
  });
