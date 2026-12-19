import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Point } from "./route";
import { parseBoundary, parseZoneMap } from "./zones";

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
/** Remaining jars per delivery day for one pin; each delivery zone has its own daily limit. */
export const deliveryAvailabilityAtQuery = (point: Point | null) => queryOptions({ queryKey: ["delivery-availability", point?.lat ?? null, point?.lng ?? null], staleTime: 0, queryFn: async () => {
  // Dates and remaining jars come from the database clock, never the device clock.
  // The database accepts no pin (days without a limit) although the generated type marks both numbers required.
  const { data, error } = await supabase.rpc("delivery_availability_at", { _lat: point?.lat ?? (null as unknown as number), _lng: point?.lng ?? (null as unknown as number) });
  if (error) throw error;
  return data.map((d) => ({ date: d.delivery_date, remaining: (d.remaining_jars as number | null) ?? null }));
} });
/** Whether delivery zones are in use, and the outlines of the zones taking orders now. */
export const zoneMapQuery = queryOptions({ queryKey: ["delivery-zone-map"], staleTime: 5 * 60_000, queryFn: async () => {
  const { data, error } = await supabase.rpc("delivery_zone_map");
  if (error) throw error;
  return parseZoneMap(data);
} });
/** Every delivery zone, for the admin. */
export const deliveryZonesQuery = queryOptions({ queryKey: ["delivery-zones"], queryFn: async () => {
  const { data, error } = await supabase.from("delivery_zones").select("id,name,boundary,enabled,driver_email").order("created_at").order("id").limit(200);
  if (error) throw error;
  return data.map((zone) => ({ ...zone, boundary: parseBoundary(zone.boundary) }));
} });

/** Only the fields needed for public checkout; never fetch factory coordinates for a guest. */
export const checkoutSettingsQuery = queryOptions({ queryKey: ["checkout-settings"], queryFn: async () => {
  const { data, error } = await supabase.from("delivery_settings").select("cutoff_time,new_jar_price_paise").eq("id", true).single();
  if (error) throw error;
  return data;
} });
