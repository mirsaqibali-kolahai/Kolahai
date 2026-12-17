/** One delivery cycle = every order scheduled for one delivery date. `date` is null for old orders placed before delivery dates existed. */
export interface CycleSummary {
  date: string | null;
  total: number;
  confirmed: number;
  scheduled: number;
  onTheWay: number;
  delivered: number;
  cancelled: number;
  /** Jars on confirmed (not cancelled) orders. */
  jars: number;
  /** Newly purchased jars on confirmed orders. */
  newJars: number;
  /** Empty jars due back on confirmed orders: one per refill. */
  empties: number;
  /** Money already received online on this cycle's orders (refunded or refund-due payments excluded). */
  onlinePaidPaise: number;
  onlinePaidOrders: number;
  /** Money drivers still collect at the door on confirmed orders. */
  doorDuePaise: number;
  /** Cancelled orders whose online payment still has to go back. */
  refundsDue: number;
}

export type CyclePhase = "active" | "upcoming" | "delivering" | "past" | "undated";

export function emptyCycle(date: string | null): CycleSummary {
  return { date, total: 0, confirmed: 0, scheduled: 0, onTheWay: 0, delivered: 0, cancelled: 0, jars: 0, newJars: 0, empties: 0, onlinePaidPaise: 0, onlinePaidOrders: 0, doorDuePaise: 0, refundsDue: 0 };
}

/** Confirmed orders that have not been delivered yet. */
export function pendingDelivery(c: CycleSummary): number {
  return c.scheduled + c.onTheWay;
}

/**
 * Where a cycle stands, judged only by its delivery date against the database clock:
 * the active cycle is the date still taking orders; earlier dates are closed.
 */
export function cyclePhase(date: string | null, activeDate: string, today: string): CyclePhase {
  if (date === null) return "undated";
  if (date === activeDate) return "active";
  if (date > activeDate) return "upcoming";
  return date >= today ? "delivering" : "past";
}

/** Cycles whose delivery day is over are records, not work in progress. */
export function isCycleReadOnly(phase: CyclePhase): boolean {
  return phase === "past";
}

/** The earliest delivery day from today on that still has jars to deliver; the active cycle when none does. */
export function nextDeliveryDate(cycles: readonly CycleSummary[], today: string, activeDate: string): string {
  const waiting = cycles
    .filter((c): c is CycleSummary & { date: string } => c.date !== null && c.date >= today && pendingDelivery(c) > 0)
    .map((c) => c.date)
    .sort();
  return waiting[0] ?? activeDate;
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${s} s`;
  return `${s} s`;
}

export const UNDATED_CYCLE = "undated";
export function cycleParam(date: string | null): string {
  return date ?? UNDATED_CYCLE;
}
export function cycleFromParam(param: string): string | null {
  return param === UNDATED_CYCLE ? null : param;
}
