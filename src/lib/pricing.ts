// Single source of the jar price; the server computes every order total from it.
export const JAR_PRICE_PAISE = 10000; // ₹100 per 20 L jar, delivery included
export const MAX_JARS = 20;

export function orderTotalPaise(quantity: number): number {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_JARS) {
    throw new Error(`Quantity must be between 1 and ${MAX_JARS}`);
  }
  return quantity * JAR_PRICE_PAISE;
}

export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  return `₹${Number.isInteger(rupees) ? rupees : rupees.toFixed(2)}`;
}
