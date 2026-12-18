import type { Tables } from "@/integrations/supabase/types";

export type Batch = Pick<Tables<"delivery_batches">, "delivery_date" | "status" | "started_at" | "completed_at" | "error" | "unassigned_count">;

export type RouteIssueKind = "failed" | "missed" | "stuck" | "waiting";

export interface RouteIssue {
  kind: RouteIssueKind;
  date: string;
  /** What the preparation recorded, in its own words. */
  error: string;
  critical: boolean;
  /** Route preparation only ever works on today's delivery date, so only today's problem can be retried. */
  retryable: boolean;
}

export interface RouteHealth {
  level: "ok" | "warning" | "critical";
  /** Today's batch, when the nightly preparation has created one. */
  today: Batch | null;
  issues: RouteIssue[];
  /** Earlier failed batches, kept as a record; their waiting orders join the next preparation. */
  pastFailures: Batch[];
  /** When routes were last saved with no order left waiting. */
  lastSuccessAt: string | null;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The nightly preparation starts at 12:00 midnight; after this many minutes without a batch it counts as missed. */
export const NIGHTLY_GRACE_MINUTES = 15;
/** A preparation still marked as running after this long has stopped and may be started again. */
export const STUCK_AFTER_MS = 15 * 60 * 1000;

/** Minutes since midnight in Srinagar for a moment of database time. */
export function minutesIntoDeliveryDay(nowMs: number): number {
  return Math.floor((((nowMs + IST_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS / 60_000);
}

/** Reads the saved delivery batches into what the admin must know: is today's route ready, and what went wrong. */
export function routeHealth(batches: readonly Batch[], today: string, nowMs: number): RouteHealth {
  const todayBatch = batches.find((b) => b.delivery_date === today) ?? null;
  const issues: RouteIssue[] = [];
  if (!todayBatch || todayBatch.status === "pending") {
    if (minutesIntoDeliveryDay(nowMs) >= NIGHTLY_GRACE_MINUTES) {
      issues.push({ kind: "missed", date: today, error: "The nightly route preparation did not run for this delivery date.", critical: true, retryable: true });
    }
  } else if (todayBatch.status === "failed") {
    issues.push({ kind: "failed", date: today, error: todayBatch.error ?? "Route preparation failed without a recorded reason.", critical: true, retryable: true });
  } else if (todayBatch.status === "generating") {
    const started = todayBatch.started_at ? Date.parse(todayBatch.started_at) : 0;
    if (nowMs - started > STUCK_AFTER_MS) {
      issues.push({ kind: "stuck", date: today, error: "Route preparation started but never finished.", critical: true, retryable: true });
    }
  } else if (todayBatch.status === "partial" && todayBatch.unassigned_count > 0) {
    issues.push({ kind: "waiting", date: today, error: todayBatch.error ?? `${todayBatch.unassigned_count} orders are still waiting for a route.`, critical: false, retryable: true });
  }
  const pastFailures = batches.filter((b) => b.status === "failed" && b.delivery_date !== today);
  const lastSuccessAt = batches
    .filter((b) => b.status === "ready" && b.completed_at)
    .map((b) => b.completed_at as string)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
  const level = issues.some((i) => i.critical) ? "critical" : issues.length ? "warning" : "ok";
  return { level, today: todayBatch, issues, pastFailures, lastSuccessAt };
}

export type PaymentBucket = "paid" | "pending" | "incomplete" | "refund_due" | "refunded" | "door";

type PaymentFields = Pick<Tables<"orders">, "status" | "payment_status" | "payment_method" | "razorpay_order_id">;

/**
 * Where an order stands for the admin's payment check. Mirrors `admin_payment_overview()` in the database:
 * an online payment that was started but not confirmed is "pending" while the order can still be paid online,
 * and "incomplete" once the order has left for delivery or was cancelled (the driver collects, or nothing is owed).
 */
export function paymentBucket(o: PaymentFields): PaymentBucket {
  if (o.payment_status === "paid") return "paid";
  if (o.payment_status === "refund_due") return "refund_due";
  if (o.payment_status === "refunded") return "refunded";
  const online = o.payment_method === "online" || o.razorpay_order_id !== null;
  if (!online) return "door";
  return o.status === "placed" ? "pending" : "incomplete";
}

export const PAYMENT_BUCKET_LABEL: Record<PaymentBucket, string> = {
  paid: "Paid online",
  pending: "Waiting for payment confirmation",
  incomplete: "Online payment not completed",
  refund_due: "Refund waiting",
  refunded: "Refunded",
  door: "Pay on delivery",
};

/** Orders the admin has to act on: money to send back, or a payment Razorpay has not confirmed yet. */
export function needsReconciliation(bucket: PaymentBucket): boolean {
  return bucket === "refund_due" || bucket === "pending";
}
