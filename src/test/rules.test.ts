import { describe, expect, it } from "vitest";
import { formatRupees, orderTotalPaise } from "@/lib/pricing";
import { isInSrinagar } from "@/lib/srinagar";
import { planRoute } from "@/lib/route";

describe("jar price", () => {
  it("charges ₹100 per jar", () => {
    expect(orderTotalPaise(1)).toBe(10000);
    expect(formatRupees(orderTotalPaise(3))).toBe("₹300");
  });
  it("rejects zero, fractional and oversized quantities", () => {
    expect(() => orderTotalPaise(0)).toThrow();
    expect(() => orderTotalPaise(1.5)).toThrow();
    expect(() => orderTotalPaise(21)).toThrow();
  });
});

describe("delivery area", () => {
  it("accepts Lal Chowk, Srinagar", () => {
    expect(isInSrinagar(34.0722, 74.8096)).toBe(true);
  });
  it("rejects Jammu and Delhi", () => {
    expect(isInSrinagar(32.7266, 74.857)).toBe(false);
    expect(isInSrinagar(28.6139, 77.209)).toBe(false);
  });
});

describe("driver route", () => {
  it("visits the nearest remaining stop next", () => {
    const start = { lat: 34.07, lng: 74.8 };
    const far = { id: "far", lat: 34.15, lng: 74.86 };
    const near = { id: "near", lat: 34.075, lng: 74.805 };
    const mid = { id: "mid", lat: 34.1, lng: 74.82 };
    expect(planRoute(start, [far, near, mid]).map((s) => s.id)).toEqual(["near", "mid", "far"]);
  });
});
