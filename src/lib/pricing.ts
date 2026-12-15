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

export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  return `₹${Number.isInteger(rupees) ? rupees : rupees.toFixed(2)}`;
}
