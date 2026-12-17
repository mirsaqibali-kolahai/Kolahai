import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cycleParam, type CycleSummary } from "./delivery-cycles";

const PAGE = 1000;

/** Which delivery date is taking orders and when it closes, from the database clock (Asia/Kolkata), never the device. */
export const cycleClockQuery = queryOptions({
  queryKey: ["delivery-cycle-clock"],
  staleTime: 0,
  refetchInterval: 60_000,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("delivery_cycle_clock");
    if (error) throw error;
    const row = data[0];
    if (!row) throw new Error("The delivery cycle is only available to the admin.");
    return {
      activeDate: row.active_date,
      today: row.today,
      closesAt: Date.parse(row.closes_at),
      /** Add to Date.now() to get database time. */
      offsetMs: Date.parse(row.server_now) - Date.now(),
    };
  },
});

/** Per-delivery-date totals, added up in the database over every order. */
export const cycleSummariesQuery = queryOptions({
  queryKey: ["orders", "cycles"],
  queryFn: async (): Promise<CycleSummary[]> => {
    const rows: CycleSummary[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase.rpc("delivery_cycle_summaries").range(from, from + PAGE - 1);
      if (error) throw error;
      for (const r of data) {
        rows.push({
          date: (r.delivery_date as string | null) ?? null,
          total: r.total_orders, confirmed: r.confirmed_orders, scheduled: r.scheduled_orders,
          onTheWay: r.on_the_way_orders, delivered: r.delivered_orders, cancelled: r.cancelled_orders, jars: r.jars, newJars: r.new_jars, empties: r.empties_expected,
          onlinePaidPaise: Number(r.online_paid_paise), onlinePaidOrders: r.online_paid_orders, doorDuePaise: Number(r.door_due_paise), refundsDue: r.refund_due_orders,
        });
      }
      if (data.length < PAGE) break;
    }
    return rows;
  },
});

/** Every order scheduled for one delivery date, however many there are. */
export const cycleOrdersQuery = (date: string | null) =>
  queryOptions({
    queryKey: ["orders", "cycle", cycleParam(date)],
    queryFn: async () => {
      const orders = [];
      for (let from = 0; ; from += PAGE) {
        const base = supabase.from("orders").select("*");
        const scoped = date === null ? base.is("delivery_date", null) : base.eq("delivery_date", date);
        const { data, error } = await scoped.order("order_number").range(from, from + PAGE - 1);
        if (error) throw error;
        orders.push(...data);
        if (data.length < PAGE) break;
      }
      return orders;
    },
  });
