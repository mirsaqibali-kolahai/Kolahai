import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const deliveryHolidaysQuery = (today: string) => queryOptions({
  queryKey: ["delivery-holidays", today],
  queryFn: async () => {
    const rows: { holiday_date: string; note: string }[] = [];
    for (let from = 0; ; from += 100) {
      const { data, error } = await supabase.from("delivery_holidays").select("holiday_date,note")
        .gte("holiday_date", today).order("holiday_date").range(from, from + 99);
      if (error) throw error;
      rows.push(...data);
      if (data.length === 0) return rows;
    }
  },
});

export const closedDeliveryDaysQuery = queryOptions({
  queryKey: ["delivery-closed-days"],
  staleTime: 0,
  refetchInterval: 20_000,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("delivery_closed_days");
    if (error) throw error;
    return data;
  },
});