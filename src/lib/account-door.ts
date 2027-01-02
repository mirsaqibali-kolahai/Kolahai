import { supabase } from "@/integrations/supabase/client";
import { TYPE_LOCKED } from "./account-type";

/** One email holds one account type. A "door" is the sign-in screen a customer came through. */
export type AccountDoor = "residential" | "business";

const DOOR_FLAG = "kolahai-sign-in-door";

/** Message when the account's saved type belongs to the other door; null when it may enter (or has no type yet). */
export function doorMismatch(door: AccountDoor, customerType: string | null): string | null {
  if (customerType !== "residential" && customerType !== "business") return null;
  return customerType === door ? null : TYPE_LOCKED[customerType];
}

/** Reads the signed-in account's own type (owner-only read) and compares it with the door. Fails closed. */
export async function doorRefusal(door: AccountDoor, userId: string): Promise<string | null> {
  const { data, error } = await supabase.from("profiles").select("customer_type").eq("user_id", userId).single();
  if (error) return "We couldn't check your account type. Please sign in again.";
  return doorMismatch(door, data.customer_type);
}

/** Remembers the door across a Google sign-in, which leaves the page and comes back. */
export function markDoor(door: AccountDoor) {
  try { window.sessionStorage.setItem(DOOR_FLAG, door); } catch { /* storage unavailable: the check is skipped */ }
}
export function takeDoor(door: AccountDoor): boolean {
  try {
    const marked = window.sessionStorage.getItem(DOOR_FLAG) === door;
    window.sessionStorage.removeItem(DOOR_FLAG);
    return marked;
  } catch { return false; }
}
