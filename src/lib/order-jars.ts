/** Jar counts saved on an order: `quantity` is every filled jar delivered, `new_jar_quantity` of them are newly purchased. */
export interface JarCounts {
  quantity: number;
  new_jar_quantity: number;
}

export type OrderKind = "refill" | "new_jar" | "mixed";

export const ORDER_KIND_LABEL: Record<OrderKind, string> = {
  refill: "REFILL ORDER",
  new_jar: "NEW JAR PURCHASE",
  mixed: "MIXED ORDER",
};

/** Jars the customer already owns and is having refilled. */
export function refillCount(o: JarCounts): number {
  return Math.max(0, o.quantity - o.new_jar_quantity);
}

/** One empty jar comes back for every refill; a newly purchased jar needs none. */
export function emptiesExpected(o: JarCounts): number {
  return refillCount(o);
}

export function orderKind(o: JarCounts): OrderKind {
  if (o.new_jar_quantity <= 0) return "refill";
  return refillCount(o) === 0 ? "new_jar" : "mixed";
}

/** New jars still to be handed over: none once the order is delivered or cancelled. */
export function newJarsToDeliver(o: JarCounts & { status: string }): number {
  return o.status === "placed" || o.status === "out_for_delivery" ? o.new_jar_quantity : 0;
}

export const EMPTY_JAR_REMINDER =
  "Please keep your empty water jars ready. Our delivery executive will collect your empty jars when delivering your fresh water.";

/** What the customer is told about empty jars before confirming. */
export function jarReminder(o: JarCounts): { reminder: string | null; newJarNote: string | null } {
  const fresh = o.new_jar_quantity;
  return {
    reminder: refillCount(o) > 0 ? EMPTY_JAR_REMINDER : null,
    newJarNote: fresh > 0
      ? `You do not need to return an empty jar for the ${fresh === 1 ? "new jar" : `${fresh} new jars`} you are buying on this delivery.`
      : null,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function describeJars(o: JarCounts): string {
  const refills = refillCount(o);
  const parts = [];
  if (refills > 0) parts.push(plural(refills, "water refill", "water refills"));
  if (o.new_jar_quantity > 0) parts.push(plural(o.new_jar_quantity, "new jar with water", "new jars with water"));
  return parts.join(" + ");
}
