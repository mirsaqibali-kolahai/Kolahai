import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type PaymentOrder = Pick<Tables<"orders">, "id" | "order_number" | "customer_name" | "phone" | "total_paise" | "status" | "payment_status" | "payment_method" | "razorpay_order_id" | "razorpay_payment_id" | "paid_at" | "refunded_at" | "delivery_date" | "created_at">;

/** Payment totals over every order, added up in the database. Admin only; others get zeros. */
export const paymentOverviewQuery = queryOptions({
  queryKey: ["orders", "payment-overview"],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("admin_payment_overview");
    if (error) throw error;
    const r = data[0];
    return {
      paidOrders: r?.paid_orders ?? 0, paidPaise: Number(r?.paid_paise ?? 0),
      pendingOrders: r?.pending_orders ?? 0, pendingPaise: Number(r?.pending_paise ?? 0),
      incompleteOrders: r?.incomplete_orders ?? 0,
      refundDueOrders: r?.refund_due_orders ?? 0, refundDuePaise: Number(r?.refund_due_paise ?? 0),
      refundedOrders: r?.refunded_orders ?? 0, refundedPaise: Number(r?.refunded_paise ?? 0),
    };
  },
});

export const ONLINE_PAYMENT_LIST_LIMIT = 100;

/** The latest orders where the customer chose or started an online payment. */
export const onlinePaymentOrdersQuery = queryOptions({
  queryKey: ["orders", "online-payments"],
  queryFn: async (): Promise<PaymentOrder[]> => {
    const { data, error } = await supabase
      .from("orders")
      .select("id,order_number,customer_name,phone,total_paise,status,payment_status,payment_method,razorpay_order_id,razorpay_payment_id,paid_at,refunded_at,delivery_date,created_at")
      .or("payment_method.eq.online,razorpay_order_id.not.is.null")
      .order("created_at", { ascending: false })
      .order("id")
      .limit(ONLINE_PAYMENT_LIST_LIMIT);
    if (error) throw error;
    return data;
  },
});
