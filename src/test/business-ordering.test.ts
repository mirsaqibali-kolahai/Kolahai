import { describe, expect, it } from "vitest";
import { bookingWindowDays } from "@/lib/delivery-planner";
import { businessUnitPricePaise, checkoutChargesPaise, tierRangeLabel } from "@/lib/pricing";
import { businessStatus } from "@/lib/business-registration";

const tiers = [
  { min_jars: 1, max_jars: 5, unit_price_paise: 9900 },
  { min_jars: 6, max_jars: 10, unit_price_paise: 8900 },
  { min_jars: 11, max_jars: null, unit_price_paise: 7900 },
];
const total = (quantity: number) => checkoutChargesPaise(quantity, businessUnitPricePaise(quantity, tiers)).total;

describe("business checkout", () => {
  it("charges every jar at the price step of the order's quantity", () => {
    expect(total(5)).toBe(5 * 9900);
    expect(total(6)).toBe(6 * 8900);
    expect(total(10)).toBe(10 * 8900);
    expect(total(11)).toBe(11 * 7900);
    expect(total(128)).toBe(128 * 7900);
  });

  it("keeps the new jar price outside the business discount", () => {
    expect(checkoutChargesPaise(12, 7900, 2, 24900)).toEqual({ water: 94800, jars: 49800, total: 144600 });
  });

  it("has no price for more than 128 jars in one order", () => {
    expect(() => businessUnitPricePaise(129, tiers)).toThrow();
  });

  it("names the quantities each price step covers", () => {
    expect(tiers.map(tierRangeLabel)).toEqual(["1–5 jars", "6–10 jars", "11 jars or more"]);
  });

  it("offers a business every open day of its calendar and a home customer three", () => {
    const days = Array.from({ length: 30 }, (_, i) => ({ date: `2027-02-${String(i + 1).padStart(2, "0")}`.replace("2027-02-29", "2027-03-01").replace("2027-02-30", "2027-03-02"), remaining: 128 }));
    expect(bookingWindowDays(days, []).length).toBe(3);
    expect(bookingWindowDays(days, [], days.length).length).toBe(30);
  });

  it("tells an approved business it can order", () => {
    expect(businessStatus("approved").text).toContain("order water at business prices");
    expect(businessStatus("pending").title).toBe("Waiting for approval");
  });
});
