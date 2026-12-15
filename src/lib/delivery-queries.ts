import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const deliverySettingsQuery = queryOptions({ queryKey: ["delivery-settings"], queryFn: async () => {
  const { data, error } = await supabase.from("delivery_settings").select("*").eq("id", true).single();
  if (error) throw error;
  return data;
} });
export const deliveryBatchesQuery = queryOptions({ queryKey: ["delivery-batches"], queryFn: async () => {
  const { data, error } = await supabase.from("delivery_batches").select("*").order("delivery_date", { ascending: false }).limit(14);
  if (error) throw error;
  return data;
} });
export const vehicleSettingsQuery = queryOptions({ queryKey: ["driver-vehicles"], queryFn: async () => {
  const { data, error } = await supabase.from("driver_emails").select("email,capacity_jars,available").order("email").limit(100);
  if (error) throw error;
  return data;
} });
export const savedDriverRoutesQuery = (userId: string) => queryOptions({ queryKey: ["delivery-routes", userId], queryFn: async () => {
  const { data, error } = await supabase.from("delivery_routes").select("*").eq("driver_id", userId).neq("status", "cancelled").order("delivery_date", { ascending: false }).limit(14);
  if (error) throw error;
  return data;
} });
export const deliveryAvailabilityQuery = queryOptions({ queryKey: ["delivery-availability"], staleTime: 0, queryFn: async () => {
  // Dates and remaining jars come from the database clock, never the device clock.
  const { data, error } = await supabase.rpc("delivery_availability");
  if (error) throw error;
  return data.map((d) => ({ date: d.delivery_date, remaining: (d.remaining_jars as number | null) ?? null }));
} });
