import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { walletTopupSchema, type WalletTopupCheckout } from "./wallet";

type StartResult = { ok: true; checkout: WalletTopupCheckout } | { ok: false; error: string };

const UNAVAILABLE = "Wallet recharge isn't available right now. Please try again.";

/** Opens a wallet recharge (₹100 to ₹50,000) for the caller's own approved business account. */
export const startWalletTopup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => walletTopupSchema.parse(d))
  .handler(async ({ data, context }): Promise<StartResult> => {
    const { data: profile, error } = await context.supabase.from("profiles").select("customer_type,business_approval_status,business_name,phone").eq("user_id", context.userId).single();
    // Pending and rejected business accounts, and home customers, have no wallet. The database refuses them again.
    if (error || profile.customer_type !== "business" || profile.business_approval_status !== "approved") {
      return { ok: false, error: "Wallet recharge is available to approved business accounts only." };
    }
    try {
      const { openWalletTopup } = await import("./razorpay.server");
      return await openWalletTopup(context.userId, data.amountPaise, { name: profile.business_name, phone: profile.phone });
    } catch (e) {
      console.error("startWalletTopup failed", e instanceof Error ? e.message : e);
      return { ok: false, error: UNAVAILABLE };
    }
  });

/** Checks with Razorpay whether one of the caller's own recharges has been paid, and credits the wallet once if so. */
export const confirmWalletTopupPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ topupId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ credited: boolean; balancePaise?: number }> => {
    // Read as the caller: only the business that started the recharge can ask about it.
    const { data: own, error } = await context.supabase.from("wallet_topups").select("id").eq("id", data.topupId).eq("user_id", context.userId).maybeSingle();
    if (error || !own) return { credited: false };
    try {
      const { confirmWalletTopup } = await import("./razorpay.server");
      const result = await confirmWalletTopup(own.id);
      if (result === "pending" || result === "unknown") return { credited: false };
      // A repeat of an already credited recharge is a success for the customer: the money is in the wallet.
      return { credited: true, balancePaise: result.balancePaise };
    } catch (e) {
      console.error("confirmWalletTopupPayment failed", e instanceof Error ? e.message : e);
      return { credited: false };
    }
  });
