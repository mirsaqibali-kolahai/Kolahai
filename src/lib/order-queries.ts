import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { localDeliveryDate } from "./delivery-planner";

export const myOrdersQuery = (userId: string) =>
  queryOptions({
    queryKey: ["orders", "mine", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .eq("customer_id", userId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });

export const deliveryOrdersQuery = (userId: string) =>
  queryOptions({
    queryKey: ["orders", "deliveries", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .eq("status", "out_for_delivery")
        .eq("driver_id", userId)
        .or(`delivery_date.is.null,delivery_date.lte.${localDeliveryDate()}`)
        .order("created_at", { ascending: true })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });

export const allOrdersQuery = queryOptions({
  queryKey: ["orders", "all"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return data;
  },
});

export interface Driver {
  email: string;
  /** Null until the driver has signed in for the first time. */
  userId: string | null;
}

export const driversQuery = queryOptions({
  queryKey: ["drivers"],
  queryFn: async (): Promise<Driver[]> => {
    const { data, error } = await supabase.rpc("list_drivers");
    if (error) throw error;
    return data.map((d) => ({ email: d.email, userId: (d.user_id as string | null) ?? null }));
  },
});

export const CANCELLATION_CLOSED_MESSAGE =
  "Order cancellation is no longer available because the daily order cutoff time has passed. Please contact Kolahai Blu support for assistance.";

/** Orders the database still allows this customer to cancel, judged by server time. */
export const cancellableOrderIdsQuery = (userId: string) =>
  queryOptions({
    queryKey: ["orders", "cancellable", userId],
    staleTime: 0,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.rpc("my_cancellable_order_ids");
      if (error) throw error;
      return data;
    },
  });
