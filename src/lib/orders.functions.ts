import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { orderInputSchema } from "./order-schema";
import { JAR_PRICE_PAISE, orderTotalPaise } from "./pricing";
import { isInSrinagar } from "./srinagar";

type PlaceOrderResult =
  | { ok: true; orderId: string; orderNumber: string; deliveryDate: string | null }
  | { ok: false; error: string; reason?: "full" | "closed" };

export const placeOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderInputSchema.parse(d))
  .handler(async ({ data, context }): Promise<PlaceOrderResult> => {
    const { data: roles, error: rolesError } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    if (rolesError || (roles ?? []).some((r) => r.role === "admin" || r.role === "driver")) {
      return { ok: false, error: "Only customer accounts can place orders." };
    }
    const { data: profile, error: profileError } = await context.supabase.from("profiles").select("customer_type").eq("user_id", context.userId).single();
    if (profileError || !profile?.customer_type) return { ok: false, error: "Complete your customer profile before placing an order." };
    if (!isInSrinagar(data.lat, data.lng)) {
      return { ok: false, error: "Sorry, we only deliver inside Srinagar." };
    }
    // The caller is verified above; the price is set here so a customer can never choose it.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("orders")
      .insert({
        customer_id: context.userId,
        customer_name: data.customerName,
        phone: data.phone,
        address: data.address,
        landmark: data.landmark,
        lat: data.lat,
        lng: data.lng,
        quantity: data.quantity,
        unit_price_paise: JAR_PRICE_PAISE,
        total_paise: orderTotalPaise(data.quantity),
        status: "placed",
        // The scheduling trigger validates this day against the cutoff and remaining capacity under a lock.
        ...(data.deliveryDate ? { delivery_date: data.deliveryDate } : {}),
      })
      .select("id,order_number,delivery_date")
      .single();
    if (error?.message.includes("DELIVERY_DATE_FULL")) return { ok: false, reason: "full", error: "That delivery day has just been fully booked." };
    if (error?.message.includes("DELIVERY_DATE_CLOSED")) return { ok: false, reason: "closed", error: "Ordering for that delivery day has closed. Please check the new delivery date and confirm again." };
    if (error || !row) {
      console.error("placeOrder failed", error);
      return { ok: false, error: "We couldn't save your order. Please try again." };
    }
    return { ok: true, orderId: row.id, orderNumber: row.order_number, deliveryDate: row.delivery_date };
  });
