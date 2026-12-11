import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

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
        .or(`status.eq.placed,and(status.eq.out_for_delivery,driver_id.eq.${userId})`)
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

export const driverEmailsQuery = queryOptions({
  queryKey: ["driver-emails"],
  queryFn: async () => {
    const { data, error } = await supabase.from("driver_emails").select("email").order("email");
    if (error) throw error;
    return data.map((d) => d.email);
  },
});
