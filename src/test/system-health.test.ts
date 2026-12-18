import { describe, expect, it } from "vitest";
import { needsReconciliation, paymentBucket, routeHealth, type Batch } from "@/lib/system-health";

const TODAY = "2026-12-19";
// 19 Dec 2026, 01:00 in Srinagar.
const ONE_AM = Date.parse("2026-12-18T19:30:00Z");
const batch = (over: Partial<Batch>): Batch => ({ delivery_date: TODAY, status: "ready", started_at: "2026-12-18T18:30:03Z", completed_at: "2026-12-18T18:30:05Z", error: null, unassigned_count: 0, ...over });

describe("nightly route alerts", () => {
  it("raises a critical alert with the date and recorded error when tonight's preparation failed, and offers a retry", () => {
    const health = routeHealth([batch({ status: "failed", error: "Save the factory GPS location in Delivery settings first." })], TODAY, ONE_AM);
    expect(health.level).toBe("critical");
    expect(health.issues).toEqual([{ kind: "failed", date: TODAY, error: "Save the factory GPS location in Delivery settings first.", critical: true, retryable: true }]);
  });
  it("is quiet when tonight's routes are ready and reports when they were saved", () => {
    const health = routeHealth([batch({}), batch({ delivery_date: "2026-12-18", completed_at: "2026-12-17T18:30:05Z" })], TODAY, ONE_AM);
    expect(health.level).toBe("ok");
    expect(health.issues).toEqual([]);
    expect(health.lastSuccessAt).toBe("2026-12-18T18:30:05Z");
  });
  it("reports a missed nightly job once 15 minutes have passed after midnight with no batch", () => {
    const yesterday = batch({ delivery_date: "2026-12-18" });
    expect(routeHealth([yesterday], TODAY, Date.parse("2026-12-18T18:40:00Z")).issues).toEqual([]);
    const late = routeHealth([yesterday], TODAY, Date.parse("2026-12-18T18:45:00Z"));
    expect(late.issues.map((i) => [i.kind, i.critical, i.retryable])).toEqual([["missed", true, true]]);
  });
  it("treats a preparation still running after 15 minutes as stopped, but not one that just started", () => {
    expect(routeHealth([batch({ status: "generating", started_at: "2026-12-18T19:25:00Z", completed_at: null })], TODAY, ONE_AM).issues).toEqual([]);
    expect(routeHealth([batch({ status: "generating", started_at: "2026-12-18T18:30:00Z", completed_at: null })], TODAY, ONE_AM).issues[0]?.kind).toBe("stuck");
  });
  it("warns, without a critical alert, when some orders still wait for a route", () => {
    const health = routeHealth([batch({ status: "partial", unassigned_count: 3, error: "Some orders remain waiting." })], TODAY, ONE_AM);
    expect(health.level).toBe("warning");
    expect(health.issues[0]).toMatchObject({ kind: "waiting", critical: false, retryable: true });
  });
  it("keeps an earlier failed day as a record without a retry, because only today's batch can be prepared", () => {
    const health = routeHealth([batch({}), batch({ delivery_date: "2026-12-17", status: "failed", error: "x" })], TODAY, ONE_AM);
    expect(health.issues).toEqual([]);
    expect(health.pastFailures.map((b) => b.delivery_date)).toEqual(["2026-12-17"]);
  });
});

describe("payment monitoring", () => {
  const order = (over: Partial<Parameters<typeof paymentBucket>[0]>) => paymentBucket({ status: "placed", payment_status: "unpaid", payment_method: "cod", razorpay_order_id: null, ...over });
  it("sorts orders into the admin's payment groups", () => {
    expect(order({})).toBe("door");
    expect(order({ payment_status: "paid", payment_method: "online" })).toBe("paid");
    expect(order({ payment_method: "online", razorpay_order_id: "order_1" })).toBe("pending");
    expect(order({ razorpay_order_id: "order_1" })).toBe("pending");
    expect(order({ payment_method: "online", razorpay_order_id: "order_1", status: "out_for_delivery" })).toBe("incomplete");
    expect(order({ payment_method: "online", status: "cancelled", payment_status: "refund_due" })).toBe("refund_due");
    expect(order({ payment_method: "online", status: "cancelled", payment_status: "refunded" })).toBe("refunded");
  });
  it("asks for reconciliation only for refunds waiting and unconfirmed payments", () => {
    expect((["paid", "pending", "incomplete", "refund_due", "refunded", "door"] as const).filter(needsReconciliation)).toEqual(["pending", "refund_due"]);
  });
});
