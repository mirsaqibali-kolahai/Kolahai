import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useOnlinePayment } from "@/hooks/use-online-payment";

const mocked = vi.hoisted(() => ({ start: vi.fn(), confirm: vi.fn(), open: vi.fn(), track: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/payments.functions", () => ({ startOnlinePayment: mocked.start, confirmOnlinePayment: mocked.confirm }));
vi.mock("@/lib/razorpay-checkout", () => ({ openCheckout: mocked.open }));
vi.mock("@/lib/meta-events", () => ({ trackMetaPurchase: mocked.track }));

const confirmation = { orderId: "order-test", value: 99, currency: "INR", paidAt: "2026-12-28T06:00:00Z" };

describe("payment tracking uses verified outcomes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocked.start.mockResolvedValue({ ok: true, checkout: { amount: 9900 } });
    mocked.open.mockResolvedValue(undefined);
    mocked.track.mockResolvedValue(true);
  });

  it("reports Purchase only after successful server verification", async () => {
    mocked.confirm.mockResolvedValue({ paid: true, confirmation });
    const { result } = renderHook(() => useOnlinePayment());
    await act(async () => expect(await result.current("order-test")).toEqual({ paid: true }));
    expect(mocked.track).toHaveBeenCalledExactlyOnceWith(confirmation);
    expect(mocked.open).toHaveBeenCalledTimes(1);
  });

  it("does not report pending or failed payments", async () => {
    mocked.confirm.mockResolvedValue({ paid: false });
    const { result } = renderHook(() => useOnlinePayment());
    await act(async () => expect(await result.current("order-test")).toEqual({ paid: false }));
    expect(mocked.track).not.toHaveBeenCalled();
  });

  it("recovers an already-paid order through verification before reporting", async () => {
    mocked.start.mockResolvedValue({ ok: false, paid: true, error: "Already paid" });
    mocked.confirm.mockResolvedValue({ paid: true, confirmation });
    const { result } = renderHook(() => useOnlinePayment());
    await act(async () => expect(await result.current("order-test")).toEqual({ paid: true }));
    expect(mocked.open).not.toHaveBeenCalled();
    expect(mocked.track).toHaveBeenCalledExactlyOnceWith(confirmation);
  });
});
