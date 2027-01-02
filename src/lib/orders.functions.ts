import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { orderInputSchema } from "./order-schema";
import { JAR_PRICE_PAISE, MAX_JARS, businessOrderTotalPaise, businessUnitPricePaise, orderTotalPaise } from "./pricing";

type PlaceOrderResult =
  | { ok: true; orderId: string; orderNumber: string; deliveryDate: string | null }
  | { ok: false; error: string; reason?: "full" | "closed" | "price" | "zone" | "approval" | "quantity" | "wallet" };

type BookedRow = { id: string; order_number: string; delivery_date: string | null; quantity: number; total_paise: number };

const NOT_APPROVED = "Your business account is waiting for approval. You can order as soon as it is approved.";
const REJECTED = "Your business account was not approved. Please contact Kolahai Blu support.";

/** Turns a database refusal into the message the customer sees; null when the failure is not a known rule. */
function bookingRefusal(message: string | undefined): Extract<PlaceOrderResult, { ok: false }> | null {
  if (!message) return null;
  if (message.includes("DELIVERY_ZONE_UNAVAILABLE")) return { ok: false, reason: "zone", error: "Sorry, we don't deliver to this location right now. Please choose another delivery location." };
  if (message.includes("DELIVERY_DATE_FULL")) return { ok: false, reason: "full", error: "That delivery day has just been fully booked." };
  if (message.includes("DELIVERY_DATE_CLOSED")) return { ok: false, reason: "closed", error: "Ordering for that delivery day has closed. Please check the new delivery date and confirm again." };
  if (message.includes("BUSINESS_NOT_APPROVED")) return { ok: false, reason: "approval", error: NOT_APPROVED };
  if (message.includes("QUANTITY_EXCEEDS_RESIDENTIAL_LIMIT")) return { ok: false, reason: "quantity", error: `You can order up to ${MAX_JARS} jars at a time.` };
  if (message.includes("INSUFFICIENT_WALLET_BALANCE")) return { ok: false, reason: "wallet", error: "Your wallet balance is not enough for this order. Recharge your wallet or choose another way to pay." };
  if (message.includes("PRICE_CHANGED") || message.includes("NEW_JAR_PRICE_UNAVAILABLE") || message.includes("BUSINESS_PRICE_UNAVAILABLE")) return { ok: false, reason: "price", error: "The price has changed. Please check the updated total and confirm again." };
  return null;
}

export const placeOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderInputSchema.parse(d))
  .handler(async ({ data, context }): Promise<PlaceOrderResult> => {
    const { data: roles, error: rolesError } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    if (rolesError || (roles ?? []).some((r) => r.role === "admin" || r.role === "driver")) {
      return { ok: false, error: "Only customer accounts can place orders." };
    }
    const { data: profile, error: profileError } = await context.supabase.from("profiles").select("customer_type,business_approval_status,address,landmark").eq("user_id", context.userId).single();
    if (profileError || !profile?.customer_type) return { ok: false, error: "Complete your customer profile before placing an order." };
    // The customer type comes from the saved account, never from the request. The database checks all of this again when the order is saved.
    const business = profile.customer_type === "business";
    if (business && profile.business_approval_status !== "approved") {
      return { ok: false, reason: "approval", error: profile.business_approval_status === "rejected" ? REJECTED : NOT_APPROVED };
    }
    if (!business && data.quantity > MAX_JARS) return { ok: false, reason: "quantity", error: `You can order up to ${MAX_JARS} jars at a time.` };
    if (!business && data.paymentMethod === "wallet") return { ok: false, reason: "wallet", error: "Wallet payment is available to approved business accounts only." };
    // The jar price comes from the admin's settings; the customer only says which price they were shown.
    let newJarPricePaise = 0;
    if (data.newJars > 0) {
      const { data: settings, error: settingsError } = await context.supabase.from("delivery_settings").select("new_jar_price_paise").eq("id", true).single();
      if (settingsError || !settings?.new_jar_price_paise) return { ok: false, reason: "price", error: "New jars are not available to order right now. You can still order a water refill." };
      if (data.newJarPricePaise !== settings.new_jar_price_paise) return { ok: false, reason: "price", error: "The new jar price has changed. Please check the updated total and confirm again." };
      newJarPricePaise = settings.new_jar_price_paise;
    }
    // Water price: ₹99 for home customers; for an approved business, the tier for this order's quantity (readable only by approved businesses).
    let unitPricePaise = JAR_PRICE_PAISE;
    if (business) {
      const { data: tiers, error: tiersError } = await context.supabase.from("business_pricing_tiers").select("min_jars,max_jars,unit_price_paise").eq("active", true).order("min_jars").limit(50);
      if (tiersError || !tiers || tiers.length === 0) return { ok: false, reason: "price", error: "Business prices are not available right now. Please try again." };
      try { unitPricePaise = businessUnitPricePaise(data.quantity, tiers); }
      catch { return { ok: false, reason: "price", error: "Business prices are not available for this quantity. Please try again." }; }
    }
    if (data.unitPricePaise !== undefined && data.unitPricePaise !== unitPricePaise) {
      return { ok: false, reason: "price", error: "The price has changed. Please check the updated total and confirm again." };
    }
    // Water and new jars are charged independently; the total is set here so a customer can never choose it.
    const totalPaise = business
      ? businessOrderTotalPaise(data.quantity, unitPricePaise, data.newJars, newJarPricePaise)
      : orderTotalPaise(data.quantity, data.newJars, newJarPricePaise);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let row: BookedRow | null = null;
    if (data.paymentMethod === "wallet") {
      // One database transaction: the order, the wallet debit and its ledger entry all succeed or none does.
      const { data: placed, error } = await supabaseAdmin.rpc("place_wallet_order", { _order: {
        customer_id: context.userId, customer_name: data.customerName, phone: data.phone, address: data.address, locality: data.locality,
        pin_code: data.pinCode, city: data.city, formatted_address: data.formattedAddress, place_id: data.placeId,
        address_components: data.components as Json, landmark: data.landmark, lat: data.lat, lng: data.lng, quantity: data.quantity,
        new_jar_quantity: data.newJars, unit_price_paise: unitPricePaise, new_jar_unit_price_paise: newJarPricePaise,
        delivery_date: data.deliveryDate ?? null,
      } });
      const refusal = bookingRefusal(error?.message);
      if (refusal) return refusal;
      if (error || !placed) {
        console.error("placeOrder (wallet) failed", error);
        return { ok: false, error: "We couldn't save your order. Your wallet was not charged. Please try again." };
      }
      row = placed as BookedRow;
    } else {
      const { data: inserted, error } = await supabaseAdmin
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
          unit_price_paise: unitPricePaise,
          new_jar_quantity: data.newJars,
          new_jar_unit_price_paise: newJarPricePaise,
          total_paise: totalPaise,
          status: "placed",
          // Only the customer's choice; the order counts as paid only after Razorpay confirms the money.
          payment_method: data.paymentMethod,
          // The scheduling trigger checks the account, the pin's delivery zone, the cutoff and that zone's remaining capacity under a lock.
          ...(data.deliveryDate ? { delivery_date: data.deliveryDate } : {}),
        })
        .select("id,order_number,delivery_date,quantity,total_paise")
        .single();
      const refusal = bookingRefusal(error?.message);
      if (refusal) return refusal;
      if (error || !inserted) {
        console.error("placeOrder failed", error);
        return { ok: false, error: "We couldn't save your order. Please try again." };
      }
      row = inserted;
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
