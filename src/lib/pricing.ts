// Single source of the water price; the server computes every order total from it.
// The new jar price is not here: the admin sets it in settings (delivery_settings.new_jar_price_paise).
export const JAR_PRICE_PAISE = 9900; // ₹99 per 20 L jar of water, delivery included
export const MAX_JARS = 20;
export const MAX_NEW_JAR_PRICE_PAISE = 1_000_000;

function checkQuantity(quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_JARS) {
    throw new Error(`Quantity must be between 1 and ${MAX_JARS}`);
  }
}

/** Water is charged on every jar delivered, refill or new. */
export function waterChargePaise(quantity: number): number {
  checkQuantity(quantity);
  return quantity * JAR_PRICE_PAISE;
}

/** The jar itself is charged only for newly purchased jars. */
export function newJarChargePaise(newJars: number, newJarPricePaise: number): number {
  if (!Number.isInteger(newJars) || newJars < 0 || newJars > MAX_JARS) throw new Error("New jars must be a whole number");
  if (newJars === 0) return 0;
  if (!Number.isInteger(newJarPricePaise) || newJarPricePaise <= 0) throw new Error("The new jar price is not set");
  return newJars * newJarPricePaise;
}

/** `quantity` is every jar delivered; `newJars` of them are newly purchased. A refill-only order never carries a jar charge. */
export function orderTotalPaise(quantity: number, newJars = 0, newJarPricePaise = 0): number {
  if (newJars > quantity) throw new Error("New jars cannot exceed the jars ordered");
  return waterChargePaise(quantity) + newJarChargePaise(newJars, newJarPricePaise);
}

/** Most jars an approved business account may book in one order: one vehicle's daily load. Home customers stay at MAX_JARS. */
export const BUSINESS_MAX_JARS = 128;

/** One business price step; the steps are kept in the database (business_pricing_tiers), never in code. */
export interface BusinessPriceTier { min_jars: number; max_jars: number | null; unit_price_paise: number }

/** The business water price per jar, decided by this one order's quantity (never by monthly consumption). */
export function businessUnitPricePaise(quantity: number, tiers: readonly BusinessPriceTier[]): number {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > BUSINESS_MAX_JARS) throw new Error(`Quantity must be between 1 and ${BUSINESS_MAX_JARS}`);
  const tier = tiers.find((t) => t.min_jars <= quantity && (t.max_jars === null || t.max_jars >= quantity));
  if (!tier || !Number.isInteger(tier.unit_price_paise) || tier.unit_price_paise <= 0) throw new Error("No business price is set for this quantity");
  return tier.unit_price_paise;
}

/** A business order: water at its tier price on every jar, plus the unchanged new jar price on newly purchased jars only. */
export function businessOrderTotalPaise(quantity: number, unitPricePaise: number, newJars = 0, newJarPricePaise = 0): number {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > BUSINESS_MAX_JARS) throw new Error(`Quantity must be between 1 and ${BUSINESS_MAX_JARS}`);
  if (!Number.isInteger(unitPricePaise) || unitPricePaise <= 0) throw new Error("The water price is not set");
  if (!Number.isInteger(newJars) || newJars < 0 || newJars > quantity) throw new Error("New jars cannot exceed the jars ordered");
  if (newJars > 0 && (!Number.isInteger(newJarPricePaise) || newJarPricePaise <= 0)) throw new Error("The new jar price is not set");
  return quantity * unitPricePaise + newJars * (newJars > 0 ? newJarPricePaise : 0);
}

export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  return `₹${Number.isInteger(rupees) ? rupees : rupees.toFixed(2)}`;
}

/** What checkout shows: water at the given price on every jar, the jar price on new jars only. The server and the database decide the real price and limits. */
export function checkoutChargesPaise(quantity: number, unitPricePaise: number, newJars = 0, newJarPricePaise = 0): { water: number; jars: number; total: number } {
  const water = quantity * unitPricePaise;
  const jars = newJars > 0 ? newJars * newJarPricePaise : 0;
  return { water, jars, total: water + jars };
}

/** "1–5 jars", "11 jars or more": the order quantities one business price step covers. */
export function tierRangeLabel(tier: BusinessPriceTier): string {
  if (tier.max_jars === null) return `${tier.min_jars} jars or more`;
  if (tier.max_jars === tier.min_jars) return `${tier.min_jars} ${tier.min_jars === 1 ? "jar" : "jars"}`;
  return `${tier.min_jars}–${tier.max_jars} jars`;
}
