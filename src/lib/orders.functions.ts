import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { orderInputSchema } from "./order-schema";
import { JAR_PRICE_PAISE, orderTotalPaise } from "./pricing";

type PlaceOrderResult =
  | { ok: true; orderId: string; orderNumber: string; deliveryDate: string | null }
  | { ok: false; error: string; reason?: "full" | "closed" | "price" | "zone" };

export const placeOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderInputSchema.parse(d))
  .handler(async ({ data, context }): Promise<PlaceOrderResult> => {
    const { data: roles, error: rolesError } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    if (rolesError || (roles ?? []).some((r) => r.role === "admin" || r.role === "driver")) {
      return { ok: false, error: "Only customer accounts can place orders." };
    }
    const { data: profile, error: profileError } = await context.supabase.from("profiles").select("customer_type,address,landmark").eq("user_id", context.userId).single();
    if (profileError || !profile?.customer_type) return { ok: false, error: "Complete your customer profile before placing an order." };
    // The jar price comes from the admin's settings; the customer only says which price they were shown.
    let newJarPricePaise = 0;
    if (data.newJars > 0) {
      const { data: settings, error: settingsError } = await context.supabase.from("delivery_settings").select("new_jar_price_paise").eq("id", true).single();
      if (settingsError || !settings?.new_jar_price_paise) return { ok: false, reason: "price", error: "New jars are not available to order right now. You can still order a water refill." };
      if (data.newJarPricePaise !== settings.new_jar_price_paise) return { ok: false, reason: "price", error: "The new jar price has changed. Please check the updated total and confirm again." };
      newJarPricePaise = settings.new_jar_price_paise;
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
        locality: data.locality,
        pin_code: data.pinCode,
        city: data.city,
        formatted_address: data.formattedAddress,
        place_id: data.placeId,
        address_components: data.components,
        landmark: data.landmark,
        lat: data.lat,
        lng: data.lng,
        quantity: data.quantity,
        unit_price_paise: JAR_PRICE_PAISE,
        new_jar_quantity: data.newJars,
        new_jar_unit_price_paise: newJarPricePaise,
        total_paise: orderTotalPaise(data.quantity, data.newJars, newJarPricePaise),
        status: "placed",
        // Only the customer's choice; the order counts as paid only after Razorpay confirms the money.
        payment_method: data.paymentMethod,
        // The scheduling trigger checks the pin's delivery zone, the cutoff and that zone's remaining capacity under a lock.
        ...(data.deliveryDate ? { delivery_date: data.deliveryDate } : {}),
      })
      .select("id,order_number,delivery_date,quantity,total_paise")
      .single();
    if (error?.message.includes("DELIVERY_ZONE_UNAVAILABLE")) return { ok: false, reason: "zone", error: "Sorry, we don't deliver to this location right now. Please choose another delivery location." };
    if (error?.message.includes("DELIVERY_DATE_FULL")) return { ok: false, reason: "full", error: "That delivery day has just been fully booked." };
    if (error?.message.includes("DELIVERY_DATE_CLOSED")) return { ok: false, reason: "closed", error: "Ordering for that delivery day has closed. Please check the new delivery date and confirm again." };
    if (error || !row) {
      console.error("placeOrder failed", error);
      return { ok: false, error: "We couldn't save your order. Please try again." };
    }
    // The order above keeps its own copy; this only updates what the next order starts from.
    const { error: addressError } = await context.supabase.rpc("save_default_address", {
      // The database accepts no id (a first address) although the generated type marks it required.
      _id: data.addressId ?? (null as unknown as string),
      _label: profile.customer_type === "business" ? "Business" : "Home",
      _address: data.address,
      _locality: data.locality,
      _pin_code: data.pinCode,
      _landmark: data.landmark,
      _lat: data.lat,
      _lng: data.lng,
      _formatted_address: data.formattedAddress,
      _city: data.city,
      // The database accepts no place ID although the generated type marks it as text.
      _place_id: data.placeId ?? (null as unknown as string),
      _address_components: data.components,
    });
    if (addressError) console.error("Saving the default delivery address failed", addressError);
    if (profile.address !== data.address || profile.landmark !== data.landmark) {
      const { error: profileUpdateError } = await context.supabase.from("profiles").update({ address: data.address, landmark: data.landmark }).eq("user_id", context.userId);
      if (profileUpdateError) console.error("Updating the profile address failed", profileUpdateError);
    }
    const { notifyBookedOrder } = await import("./order-notifications.server");
    await notifyBookedOrder(row);
    return { ok: true, orderId: row.id, orderNumber: row.order_number, deliveryDate: row.delivery_date };
  });
