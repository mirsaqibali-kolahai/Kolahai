import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Point } from "./route";

/** Business water prices by order quantity; the database shows them to approved businesses only. */
export const businessPriceTiersQuery = (userId: string) => queryOptions({ queryKey: ["business-price-tiers", userId], staleTime: 60_000, queryFn: async () => {
  const { data, error } = await supabase.from("business_pricing_tiers").select("min_jars,max_jars,unit_price_paise").eq("active", true).order("min_jars").limit(50);
  if (error) throw error;
  return data;
} });

/** The signed-in customer's own booking calendar for one pin: the database gives an approved business 30 days and refuses an unapproved one. */
export const myDeliveryWindowQuery = (userId: string, point: Point | null) => queryOptions({ queryKey: ["delivery-availability", "window", userId, point?.lat ?? null, point?.lng ?? null], staleTime: 0, queryFn: async () => {
  // The database accepts no pin (days without a limit) although the generated type marks both numbers required.
  const { data, error } = await supabase.rpc("delivery_availability_window", { _lat: point?.lat ?? (null as unknown as number), _lng: point?.lng ?? (null as unknown as number) });
  if (error) throw error;
  return data.map((d) => ({ date: d.delivery_date, remaining: (d.remaining_jars as number | null) ?? null }));
} });
