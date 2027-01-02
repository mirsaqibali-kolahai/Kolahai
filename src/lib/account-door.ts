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

/** How long a started sign-in is remembered: long enough to open the emailed link or return from Google. */
const DOOR_FLAG_MS = 30 * 60 * 1000;

/**
 * Remembers the door for a sign-in that finishes on a fresh page load: a Google sign-in, or the
 * emailed link opened in another tab of this browser.
 */
export function markDoor(door: AccountDoor) {
  try { window.localStorage.setItem(DOOR_FLAG, JSON.stringify({ door, at: Date.now() })); } catch { /* storage unavailable: the check is skipped */ }
}
/** Forgets a started sign-in and says whether it was started, recently, at this door. */
export function takeDoor(door: AccountDoor): boolean {
  try {
    const raw = window.localStorage.getItem(DOOR_FLAG);
    window.localStorage.removeItem(DOOR_FLAG);
    if (!raw) return false;
    const saved: unknown = JSON.parse(raw);
    if (typeof saved !== "object" || saved === null) return false;
    const entry = saved as { door?: unknown; at?: unknown };
    return entry.door === door && typeof entry.at === "number" && Date.now() - entry.at < DOOR_FLAG_MS;
  } catch { return false; }
}
