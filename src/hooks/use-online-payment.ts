import { useServerFn } from "@tanstack/react-start";
import { useCallback } from "react";
import { toast } from "sonner";
import { confirmOnlinePayment, startOnlinePayment } from "@/lib/payments.functions";
import { openCheckout } from "@/lib/razorpay-checkout";
import { trackMetaPurchase } from "@/lib/meta-events";

/** Pays for one of the customer's orders online. Resolves to whether Razorpay confirmed the money; never throws. */
export function useOnlinePayment() {
  const start = useServerFn(startOnlinePayment);
  const confirm = useServerFn(confirmOnlinePayment);
  return useCallback(async (orderId: string): Promise<{ paid: boolean; error?: string }> => {
    try {
      const started = await start({ data: { orderId } });
      if (!started.ok && !started.paid) return { paid: false, error: started.error };
      if (started.ok) await openCheckout(started.checkout, (message) => toast.error(message));
      const outcome = await confirm({ data: { orderId } });
      if (outcome.paid && outcome.confirmation) await trackMetaPurchase(outcome.confirmation);
      return { paid: outcome.paid };
    } catch {
      return { paid: false, error: "Online payment isn't available right now. You can pay the driver at your door." };
    }
  }, [start, confirm]);
}
