import { beforeEach, describe, expect, it, vi } from "vitest";

// The real payment code (confirmation, checkout opening, refund, webhook) runs here against a
// stand-in Razorpay and a stand-in orders table, so every payment situation can be replayed without money.

type OrderRow = {
  id: string; order_number: string; customer_name: string; phone: string; total_paise: number; status: string;
  payment_status: string; payment_method: string; razorpay_order_id: string | null; razorpay_payment_id: string | null;
  paid_at: string | null; refunded_at: string | null; refund_claimed_at?: string | null;
};
type RzpOrder = { id: string; amount: number; amount_paid: number; currency: string; status: "created" | "attempted" | "paid" };
type RzpPayment = { id: string; amount: number; status: string; currency: string };

const db = vi.hoisted(() => ({ orders: [] as OrderRow[], paidWrites: 0, failNextWrite: false }));

vi.mock("@/integrations/supabase/client.server", () => {
  class Query implements PromiseLike<{ data: OrderRow[]; error: { message: string } | null }> {
    private filters: [keyof OrderRow, unknown][] = [];
    private anyOf: ((row: OrderRow) => boolean)[][] = [];
    constructor(private patch: Partial<OrderRow> | null) {}
    select() { return this; }
    eq(key: keyof OrderRow, value: unknown) { this.filters.push([key, value]); return this; }
    /** The two conditions the refund claim uses: "column.is.null" and "column.lt.value". */
    or(expression: string) {
      this.anyOf.push(expression.split(",").map((part) => {
        const [column = "", operator = "", ...rest] = part.split(".");
        const value = rest.join(".");
        return (row: OrderRow) => {
          const current = row[column as keyof OrderRow] ?? null;
          return operator === "is" ? current === null : operator === "lt" ? current !== null && String(current) < value : false;
        };
      }));
      return this;
    }
    private rows() { return db.orders.filter((row) => this.filters.every(([k, v]) => row[k] === v) && this.anyOf.every((group) => group.some((test) => test(row)))); }
    async maybeSingle() { return { data: this.rows()[0] ?? null, error: null }; }
    then<A, B>(resolve: (v: { data: OrderRow[]; error: { message: string } | null }) => A | PromiseLike<A>, reject?: (e: unknown) => B | PromiseLike<B>): PromiseLike<A | B> {
      return Promise.resolve().then(() => {
        if (!this.patch) return { data: this.rows(), error: null };
        // "Saving the result failed": the write that records a payment or refund, not the short refund claim before it.
        if (db.failNextWrite && this.patch.payment_status !== undefined) { db.failNextWrite = false; return { data: [], error: { message: "database unavailable" } }; }
        const changed = this.rows();
        for (const row of changed) {
          Object.assign(row, this.patch);
          // The database rule: a paid order that is (or becomes) cancelled is owed a refund.
          if (row.status === "cancelled" && row.payment_status === "paid") row.payment_status = "refund_due";
          if (this.patch.payment_status === "paid") db.paidWrites += 1;
        }
        return { data: changed, error: null };
      }).then(resolve, reject);
    }
  }
  return { supabaseAdmin: { from: () => ({ select: () => new Query(null), update: (patch: Partial<OrderRow>) => new Query(patch) }) } };
});

const rzp = { orders: new Map<string, RzpOrder>(), payments: new Map<string, RzpPayment[]>(), refunds: new Map<string, { id: string; amount: number }[]>(), calls: [] as string[], failNext: 0, seq: 0 };
const count = (prefix: string) => rzp.calls.filter((c) => c.startsWith(prefix)).length;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function fakeRazorpay(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace("https://connector-gateway.lovable.dev/razorpay/", "");
  const method = init?.method ?? "GET";
  rzp.calls.push(`${method} ${path}`);
  if (rzp.failNext > 0) { rzp.failNext -= 1; return json({ error: { description: "Razorpay is unavailable" } }, 503); }
  const body = (typeof init?.body === "string" ? JSON.parse(init.body) : {}) as { amount?: number };
  const parts = path.split("/");
  if (method === "POST" && path === "orders") {
    const order: RzpOrder = { id: `order_T${++rzp.seq}`, amount: body.amount ?? 0, amount_paid: 0, currency: "INR", status: "created" };
    rzp.orders.set(order.id, order); rzp.payments.set(order.id, []);
    return json(order);
  }
  if (parts[0] === "orders" && parts[2] === "payments") return json({ items: rzp.payments.get(parts[1] ?? "") ?? [] });
  if (parts[0] === "orders" && parts[1]) return json(rzp.orders.get(parts[1]) ?? { error: {} }, rzp.orders.has(parts[1]) ? 200 : 404);
  if (parts[0] === "payments" && parts[2] === "refunds") return json({ items: rzp.refunds.get(parts[1] ?? "") ?? [] });
  if (method === "POST" && parts[0] === "payments" && parts[2] === "refund") {
    const list = rzp.refunds.get(parts[1] ?? "") ?? [];
    list.push({ id: `rfnd_T${++rzp.seq}`, amount: body.amount ?? 0 }); rzp.refunds.set(parts[1] ?? "", list);
    return json(list[list.length - 1]);
  }
  if (method === "POST" && parts[0] === "payments" && parts[2] === "capture") {
    for (const list of rzp.payments.values()) for (const p of list) if (p.id === parts[1]) { p.status = "captured"; return json(p); }
  }
  return json({ error: { description: "not found" } }, 404);
}

/** What Razorpay holds after the customer acts in the payment sheet. */
function customerPays(rzpOrderId: string, outcome: "captured" | "failed" | "authorized", amount?: number, currency = "INR") {
  const order = rzp.orders.get(rzpOrderId);
  if (!order) throw new Error("no such Razorpay order");
  const paid = amount ?? order.amount;
  rzp.payments.get(rzpOrderId)?.push({ id: `pay_T${++rzp.seq}`, amount: paid, status: outcome, currency });
  order.status = outcome === "captured" && paid === order.amount ? "paid" : "attempted";
  if (outcome === "captured") order.amount_paid = paid;
}

function newOrder(total = 19800): OrderRow {
  const n = db.orders.length + 1;
  const row: OrderRow = { id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, order_number: `KB-T${n}`, customer_name: "Test", phone: "9000000000", total_paise: total, status: "placed", payment_status: "unpaid", payment_method: "online", razorpay_order_id: null, razorpay_payment_id: null, paid_at: null, refunded_at: null };
  db.orders.push(row);
  return row;
}

async function open(order: OrderRow) {
  const { openOrderPayment } = await import("@/lib/razorpay.server");
  const result = await openOrderPayment(order.id);
  if (!result.ok) throw new Error(result.error);
  return result.checkout;
}

async function webhook(body: unknown) {
  const { Route } = await import("@/routes/api/public/razorpay-webhook");
  const server = Route.options.server as unknown as { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } };
  const request = new Request("https://kolahai.com/api/public/razorpay-webhook", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
  return server.handlers.POST({ request });
}
const paidEvent = (rzpOrderId: string) => ({ event: "payment.captured", payload: { payment: { entity: { order_id: rzpOrderId, status: "captured" } } } });

beforeEach(() => {
  db.orders.length = 0; db.paidWrites = 0; db.failNextWrite = false;
  rzp.orders.clear(); rzp.payments.clear(); rzp.refunds.clear(); rzp.calls.length = 0; rzp.failNext = 0;
  vi.stubEnv("LOVABLE_API_KEY", "test-key"); vi.stubEnv("RAZORPAY_CONNECTION_KEY", "test-connection"); vi.stubEnv("RAZORPAY_CONNECTION_KEY_ID", "rzp_test_stub");
  vi.stubGlobal("fetch", vi.fn(fakeRazorpay));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("online payment lifecycle", () => {
  it("successful payment: charges the saved order total and is recorded only after Razorpay confirms it", async () => {
    const order = newOrder(19800);
    const checkout = await open(order);
    expect(checkout.amount).toBe(19800);
    expect(order.payment_status).toBe("unpaid");
    customerPays(checkout.rzpOrderId, "captured");
    const { confirmOrderPayment } = await import("@/lib/razorpay.server");
    expect(await confirmOrderPayment(order.id)).toBe("paid");
    expect(order).toMatchObject({ payment_status: "paid", payment_method: "online" });
    expect(order.razorpay_payment_id).toMatch(/^pay_/);
    expect(order.paid_at).not.toBeNull();
  });

  it("failed payment: the order stays unpaid and payable at the door", async () => {
    const order = newOrder();
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "failed");
    const { confirmOrderPayment } = await import("@/lib/razorpay.server");
    expect(await confirmOrderPayment(order.id)).toBe("pending");
    expect(order).toMatchObject({ payment_status: "unpaid", status: "placed", razorpay_payment_id: null });
  });

  it("abandoned checkout: nothing is recorded, and reopening reuses the same Razorpay order", async () => {
    const order = newOrder();
    const first = await open(order);
    const { confirmOrderPayment } = await import("@/lib/razorpay.server");
    expect(await confirmOrderPayment(order.id)).toBe("pending");
    const second = await open(order);
    expect(second.rzpOrderId).toBe(first.rzpOrderId);
    expect(count("POST orders")).toBe(1);
    expect(order.payment_status).toBe("unpaid");
  });

  it("delayed confirmation: pending when the customer returns, paid when the webhook arrives later", async () => {
    const order = newOrder();
    const checkout = await open(order);
    const { confirmOrderPayment } = await import("@/lib/razorpay.server");
    expect(await confirmOrderPayment(order.id)).toBe("pending");
    customerPays(checkout.rzpOrderId, "captured");
    expect((await webhook(paidEvent(checkout.rzpOrderId))).status).toBe(200);
    expect(order.payment_status).toBe("paid");
  });

  it("duplicate webhook delivery: the payment is recorded exactly once", async () => {
    const order = newOrder();
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured");
    expect((await webhook(paidEvent(checkout.rzpOrderId))).status).toBe(200);
    const paidAt = order.paid_at;
    const callsAfterFirst = rzp.calls.length;
    for (let i = 0; i < 3; i += 1) expect((await webhook(paidEvent(checkout.rzpOrderId))).status).toBe(200);
    expect(db.paidWrites).toBe(1);
    expect(order.paid_at).toBe(paidAt);
    expect(rzp.calls.length).toBe(callsAfterFirst);
  });

  it("two confirmations at the same moment (browser and webhook) still record one payment", async () => {
    const order = newOrder();
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured");
    const { confirmOrderPayment } = await import("@/lib/razorpay.server");
    const [a, b] = await Promise.all([confirmOrderPayment(order.id), webhook(paidEvent(checkout.rzpOrderId))]);
    expect(a).toBe("paid");
    expect(b.status).toBe(200);
    expect(db.paidWrites).toBe(1);
  });

  it("webhook retry: answers 500 while Razorpay or the database cannot be reached, then records the payment on the retry", async () => {
    const order = newOrder();
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured");
    rzp.failNext = 1;
    expect((await webhook(paidEvent(checkout.rzpOrderId))).status).toBe(500);
    expect(order.payment_status).toBe("unpaid");
    db.failNextWrite = true;
    expect((await webhook(paidEvent(checkout.rzpOrderId))).status).toBe(500);
    expect(order.payment_status).toBe("unpaid");
    expect((await webhook(paidEvent(checkout.rzpOrderId))).status).toBe(200);
    expect(order.payment_status).toBe("paid");
    expect(db.paidWrites).toBe(1);
  });

  it("forged or unknown webhooks change nothing", async () => {
    const order = newOrder();
    const checkout = await open(order);
    // Claims "captured" for a real order that Razorpay says is unpaid.
    expect((await webhook(paidEvent(checkout.rzpOrderId))).status).toBe(200);
    expect(order.payment_status).toBe("unpaid");
    const before = rzp.calls.length;
    expect((await webhook(paidEvent("order_NotOurs123"))).status).toBe(200);
    expect((await webhook("not json")).status).toBe(200);
    expect((await webhook({ payload: { payment: { entity: { order_id: "x'; drop table orders" } } } })).status).toBe(200);
    expect(rzp.calls.length).toBe(before);
    expect(order.payment_status).toBe("unpaid");
  });

  it("a payment for less than the order total is not accepted as paid", async () => {
    const order = newOrder(19800);
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured", 100);
    const { confirmOrderPayment } = await import("@/lib/razorpay.server");
    expect(await confirmOrderPayment(order.id)).toBe("pending");
    expect(order.payment_status).toBe("unpaid");
  });

  it("duplicate payment prevention: a paid order cannot be paid again", async () => {
    const order = newOrder();
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured");
    const { openOrderPayment } = await import("@/lib/razorpay.server");
    // The customer paid in a UPI app and never returned; opening payment again finds the money first.
    expect(await openOrderPayment(order.id)).toMatchObject({ ok: false, paid: true });
    expect(order.payment_status).toBe("paid");
    expect(await openOrderPayment(order.id)).toMatchObject({ ok: false, paid: true });
    expect(count("POST orders")).toBe(1);
  });

  it("an order already out for delivery can no longer be paid online", async () => {
    const order = newOrder();
    order.status = "out_for_delivery";
    const { openOrderPayment } = await import("@/lib/razorpay.server");
    expect(await openOrderPayment(order.id)).toMatchObject({ ok: false, paid: false });
    expect(count("POST orders")).toBe(0);
  });

  it("refund: a cancelled paid order is refunded once, however often it is requested", async () => {
    const order = newOrder(19800);
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured");
    const { confirmOrderPayment, refundOrderPayment } = await import("@/lib/razorpay.server");
    await confirmOrderPayment(order.id);
    order.status = "cancelled"; order.payment_status = "refund_due"; // what the database does on cancellation
    rzp.failNext = 1;
    await expect(refundOrderPayment(order.id)).rejects.toThrow();
    expect(order.payment_status).toBe("refund_due");
    expect(await refundOrderPayment(order.id)).toBe("refunded");
    expect(order.payment_status).toBe("refunded");
    expect(order.refunded_at).not.toBeNull();
    expect(await refundOrderPayment(order.id)).toBe("refunded");
    expect(count("POST payments")).toBe(1);
    expect(rzp.refunds.get(order.razorpay_payment_id ?? "")).toEqual([expect.objectContaining({ amount: 19800 })]);
  });

  it("refund retry after an interruption does not send the money twice", async () => {
    const order = newOrder();
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured");
    const { confirmOrderPayment, refundOrderPayment } = await import("@/lib/razorpay.server");
    await confirmOrderPayment(order.id);
    order.status = "cancelled"; order.payment_status = "refund_due";
    db.failNextWrite = true; // Razorpay accepted the refund, saving the result failed
    await expect(refundOrderPayment(order.id)).rejects.toThrow();
    expect(order.payment_status).toBe("refund_due");
    expect(await refundOrderPayment(order.id)).toBe("refunded");
    expect(count("POST payments")).toBe(1);
  });

  it("money that arrives after the order was cancelled is sent straight back", async () => {
    const order = newOrder();
    const checkout = await open(order);
    order.status = "cancelled";
    customerPays(checkout.rzpOrderId, "captured");
    expect((await webhook(paidEvent(checkout.rzpOrderId))).status).toBe(200);
    expect(order.payment_status).toBe("refunded");
    expect(count("POST payments")).toBe(1);
  });

  it("an unpaid or cash order is never refunded", async () => {
    const order = newOrder();
    const { refundOrderPayment } = await import("@/lib/razorpay.server");
    expect(await refundOrderPayment(order.id)).toBe("nothing_due");
    expect(rzp.calls.length).toBe(0);
  });
});

describe("payment hardening (Stage 1)", () => {
  it("money captured in another currency is never recorded as paid", async () => {
    const order = newOrder(19800);
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured", undefined, "USD");
    const { confirmOrderPayment } = await import("@/lib/razorpay.server");
    expect(await confirmOrderPayment(order.id)).toBe("pending");
    expect(order).toMatchObject({ payment_status: "unpaid", razorpay_payment_id: null });
    expect(db.paidWrites).toBe(0);
  });

  it("a Razorpay order in another currency is never recorded as paid", async () => {
    const order = newOrder(19800);
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured");
    const held = rzp.orders.get(checkout.rzpOrderId);
    if (held) held.currency = "USD";
    const { confirmOrderPayment } = await import("@/lib/razorpay.server");
    expect(await confirmOrderPayment(order.id)).toBe("pending");
    expect(order.payment_status).toBe("unpaid");
  });

  it("two refund requests at the same moment send the money back once", async () => {
    const order = newOrder(19800);
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured");
    const { confirmOrderPayment, refundOrderPayment } = await import("@/lib/razorpay.server");
    await confirmOrderPayment(order.id);
    order.status = "cancelled"; order.payment_status = "refund_due";
    const results = await Promise.all([refundOrderPayment(order.id), refundOrderPayment(order.id), refundOrderPayment(order.id)]);
    expect(results.filter((r) => r === "refunded")).toHaveLength(1);
    expect(count("POST payments/")).toBe(1);
    expect(rzp.refunds.get(order.razorpay_payment_id ?? "")).toHaveLength(1);
    expect(order).toMatchObject({ payment_status: "refunded", refund_claimed_at: null });
    // A later request sees the finished refund.
    expect(await refundOrderPayment(order.id)).toBe("refunded");
    expect(count("POST payments/")).toBe(1);
  });

  it("a refund that failed at Razorpay can be retried straight away", async () => {
    const order = newOrder(19800);
    const checkout = await open(order);
    customerPays(checkout.rzpOrderId, "captured");
    const { confirmOrderPayment, refundOrderPayment } = await import("@/lib/razorpay.server");
    await confirmOrderPayment(order.id);
    order.status = "cancelled"; order.payment_status = "refund_due";
    rzp.failNext = 1;
    await expect(refundOrderPayment(order.id)).rejects.toThrow();
    expect(order).toMatchObject({ payment_status: "refund_due", refund_claimed_at: null });
    expect(await refundOrderPayment(order.id)).toBe("refunded");
    expect(rzp.refunds.get(order.razorpay_payment_id ?? "")).toHaveLength(1);
  });
});
