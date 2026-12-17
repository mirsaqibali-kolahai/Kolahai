import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { distributeRoutes, localDeliveryDate, MAX_BATCH_ORDERS, MAX_ZONED_DAY_ORDERS, type PlannedRoute } from "./delivery-planner";
import { groupStopsByZone, parseBoundary } from "./zones";
import { roadMatrix } from "./road-matrix.server";

export async function generateDailyRoutes() {
  const date = localDeliveryDate();
  const { data: token, error: claimError } = await supabaseAdmin.rpc("begin_delivery_batch", { _date: date });
  if (claimError) throw new Error(claimError.message);
  if (!token) return { date, message: "This batch is already prepared or being prepared." };
  try {
    const { data: settings, error: settingsError } = await supabaseAdmin.from("delivery_settings").select("*").eq("id", true).single();
    if (settingsError || settings?.factory_lat == null || settings.factory_lng == null) throw new Error("Save the factory GPS location in Delivery settings first.");
    // With delivery zones in use each zone is calculated on its own, for its own driver.
    const { count: zoneCount, error: zoneCountError } = await supabaseAdmin.from("delivery_zones").select("id", { count: "exact", head: true });
    if (zoneCountError) throw new Error(zoneCountError.message);
    const zoned = (zoneCount ?? 0) > 0;
    const dayLimit = zoned ? MAX_ZONED_DAY_ORDERS : MAX_BATCH_ORDERS;
    const { count, error: countError } = await supabaseAdmin.from("orders").select("id", { count: "exact", head: true }).eq("status", "placed").is("route_id", null).lte("delivery_date", date);
    if (countError) throw new Error(countError.message);
    if ((count ?? 0) > dayLimit) throw new Error(`This batch has ${count} orders, above the ${dayLimit}-order calculation limit. No orders were changed; increase processing capacity before retrying.`);
    const { data: orders, error: orderError } = await supabaseAdmin.from("orders").select("id,quantity,lat,lng,zone_id").eq("status", "placed").is("route_id", null).lte("delivery_date", date).order("created_at").order("id").limit(dayLimit);
    if (orderError) throw new Error(orderError.message);
    const [{ data: approved, error: driversError }, { data: roles, error: rolesError }, { data: existing, error: existingError }] = await Promise.all([
      supabaseAdmin.from("driver_emails").select("email,capacity_jars,available").eq("available", true).order("email").limit(100),
      supabaseAdmin.from("user_roles").select("user_id").eq("role", "driver").order("user_id").limit(100),
      supabaseAdmin.from("delivery_routes").select("driver_id").eq("delivery_date", date).neq("status", "cancelled").order("created_at").limit(100),
    ]);
    if (driversError || rolesError || existingError) throw new Error("Couldn't read available drivers.");
    const occupied = new Set((existing ?? []).map((r) => r.driver_id));
    const vehicles = [];
    // Auth users are resolved in one privileged RPC, not a per-driver auth lookup.
    const { data: users, error: userError } = await supabaseAdmin.rpc("delivery_available_drivers");
    if (userError) throw new Error(userError.message);
    const approvedEmails = new Map((approved ?? []).map((d) => [d.email, d]));
    const driverIds = new Set((roles ?? []).map((r) => r.user_id));
    for (const u of users ?? []) {
      const d = approvedEmails.get(u.email);
      if (d?.capacity_jars && driverIds.has(u.user_id) && !occupied.has(u.user_id)) vehicles.push({ id: u.user_id, capacity: d.capacity_jars });
    }
    const factory = { lat: settings.factory_lat, lng: settings.factory_lng };
    const routes: PlannedRoute[] = [];
    const notes: string[] = [];
    if (zoned) {
      const { data: zoneRows, error: zoneError } = await supabaseAdmin.rpc("delivery_active_zone_rows");
      if (zoneError) throw new Error(zoneError.message);
      // A driver who already has a route today keeps it; their zone's new orders wait.
      const zones = (zoneRows ?? []).filter((z) => !occupied.has(z.driver_id)).map((z) => ({ id: z.id, name: z.name, boundary: parseBoundary(z.boundary), driverId: z.driver_id, capacity: z.capacity }));
      const { byZone } = groupStopsByZone((orders ?? []).map((o) => ({ id: o.id, quantity: o.quantity, lat: o.lat, lng: o.lng, zoneId: o.zone_id })), zones);
      for (const zone of zones) {
        const stops = byZone.get(zone.id) ?? [];
        if (!stops.length) continue;
        if (stops.length > MAX_BATCH_ORDERS) {
          notes.push(`${zone.name} has ${stops.length} orders, above the ${MAX_BATCH_ORDERS}-order calculation limit, so its route was not prepared.`);
          continue;
        }
        // Every order of a zone goes to that zone's driver, up to the vehicle's capacity.
        const plan = distributeRoutes(stops, [{ id: zone.driverId, capacity: zone.capacity }], await roadMatrix([factory, ...stops]));
        routes.push(...plan.routes);
      }
    } else {
      if (orders?.length && !vehicles.length) throw new Error("No available approved drivers with saved vehicle capacity. Set driver capacity and availability, then retry.");
      const matrix = orders?.length ? await roadMatrix([factory, ...orders]) : [];
      routes.push(...distributeRoutes(orders ?? [], vehicles, matrix).routes);
    }
    const { data: waiting, error: saveError } = await supabaseAdmin.rpc("finish_delivery_batch", {
      _date: date, _token: token,
      _routes: routes.map((r) => ({ driverId: r.driverId, orderIds: r.stops.map((o) => o.id), distanceMeters: r.distanceMeters, durationSeconds: r.durationSeconds })),
    });
    if (saveError) throw new Error(saveError.message);
    return { date, message: [`${routes.length} driver route${routes.length === 1 ? "" : "s"} saved. ${waiting ?? 0} orders remain waiting.`, ...notes].join(" ") };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Route preparation failed. Please retry.";
    const { error: updateError } = await supabaseAdmin.from("delivery_batches").update({ status: "failed", error: message, completed_at: new Date().toISOString() }).eq("delivery_date", date).eq("generation_token", token).eq("status", "generating");
    if (updateError) console.error("Couldn't record batch failure", updateError.message);
    throw new Error(message);
  }
}