import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { distributeRoutes, localDeliveryDate, MAX_BATCH_ORDERS } from "./delivery-planner";
import { roadMatrix } from "./road-matrix.server";

export async function generateDailyRoutes() {
  const date = localDeliveryDate();
  const { data: token, error: claimError } = await supabaseAdmin.rpc("begin_delivery_batch", { _date: date });
  if (claimError) throw new Error(claimError.message);
  if (!token) return { date, message: "This batch is already prepared or being prepared." };
  try {
    const { data: settings, error: settingsError } = await supabaseAdmin.from("delivery_settings").select("*").eq("id", true).single();
    if (settingsError || settings?.factory_lat == null || settings.factory_lng == null) throw new Error("Save the factory GPS location in Delivery settings first.");
    const { count, error: countError } = await supabaseAdmin.from("orders").select("id", { count: "exact", head: true }).eq("status", "placed").is("route_id", null).lte("delivery_date", date);
    if (countError) throw new Error(countError.message);
    if ((count ?? 0) > MAX_BATCH_ORDERS) throw new Error(`This batch has ${count} orders, above the ${MAX_BATCH_ORDERS}-order calculation limit. No orders were changed; increase processing capacity before retrying.`);
    const { data: orders, error: orderError } = await supabaseAdmin.from("orders").select("id,quantity,lat,lng").eq("status", "placed").is("route_id", null).lte("delivery_date", date).order("created_at").limit(MAX_BATCH_ORDERS);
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
    if (orders?.length && !vehicles.length) throw new Error("No available approved drivers with saved vehicle capacity. Set driver capacity and availability, then retry.");
    const points = [{ lat: settings.factory_lat, lng: settings.factory_lng }, ...(orders ?? [])];
    const matrix = orders?.length ? await roadMatrix(points) : [];
    const plan = distributeRoutes(orders ?? [], vehicles, matrix);
    const { data: waiting, error: saveError } = await supabaseAdmin.rpc("finish_delivery_batch", {
      _date: date, _token: token,
      _routes: plan.routes.map((r) => ({ driverId: r.driverId, orderIds: r.stops.map((o) => o.id), distanceMeters: r.distanceMeters, durationSeconds: r.durationSeconds })),
    });
    if (saveError) throw new Error(saveError.message);
    return { date, message: `${plan.routes.length} driver route${plan.routes.length === 1 ? "" : "s"} saved. ${waiting ?? 0} orders remain waiting.` };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Route preparation failed. Please retry.";
    const { error: updateError } = await supabaseAdmin.from("delivery_batches").update({ status: "failed", error: message, completed_at: new Date().toISOString() }).eq("delivery_date", date).eq("generation_token", token).eq("status", "generating");
    if (updateError) console.error("Couldn't record batch failure", updateError.message);
    throw new Error(message);
  }
}