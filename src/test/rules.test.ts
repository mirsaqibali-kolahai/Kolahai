import { describe, expect, it } from "vitest";
import { formatRupees, orderTotalPaise } from "@/lib/pricing";
import { isInSrinagar } from "@/lib/srinagar";
import { planRoute } from "@/lib/route";

describe("jar price", () => {
  it("charges ₹99 per jar", () => {
    expect(orderTotalPaise(1)).toBe(9900);
    expect(formatRupees(orderTotalPaise(3))).toBe("₹297");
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

import { orderInputSchema } from "@/lib/order-schema";
import { formatFullAddress, isCompleteAddress } from "@/lib/address-schema";

describe("delivery address on an order", () => {
  const order = { customerName: "Saqib Ali", phone: "9622953994", address: "Residency Road, Lal Chowk, Srinagar", locality: "Lal Chowk", city: "Srinagar", pinCode: "190001", formattedAddress: "Residency Road, Lal Chowk, Srinagar, Jammu and Kashmir 190001", placeId: null, components: [], landmark: "", quantity: 1, newJars: 0, lat: 34.07, lng: 74.82 };
  it("requires a readable address and an exact pin; PIN code and locality only where Google has them", () => {
    expect(orderInputSchema.safeParse(order).success).toBe(true);
    expect(orderInputSchema.safeParse({ ...order, address: "" }).success).toBe(false);
    expect(orderInputSchema.safeParse({ ...order, pinCode: "19000" }).success).toBe(false);
    expect(orderInputSchema.safeParse({ ...order, pinCode: "", locality: "" }).success).toBe(true);
    const { lat: _lat, ...noPin } = order;
    expect(orderInputSchema.safeParse(noPin).success).toBe(false);
  });
  it("reuses a saved address once it has a readable address", () => {
    expect(isCompleteAddress({ address: "Residency Road, Lal Chowk, Srinagar" })).toBe(true);
    expect(isCompleteAddress({ address: "" })).toBe(false);
  });
  it("shows the address with its PIN code and never repeats the area", () => {
    expect(formatFullAddress({ address: "House 12, Residency Road", locality: "Rajbagh", pin_code: "190008" })).toBe("House 12, Residency Road, Rajbagh – 190008");
    expect(formatFullAddress({ address: "Residency Road, Lal Chowk, Srinagar", locality: "Lal Chowk", pin_code: "190001" })).toBe("Residency Road, Lal Chowk, Srinagar – 190001");
    expect(formatFullAddress({ address: "Khunmoh, Srinagar", locality: "Khunmoh", pin_code: "" })).toBe("Khunmoh, Srinagar");
  });
});

import { summarizeGeocode } from "@/lib/geocode-format";
import { stopNavigationUrl } from "@/lib/route";

describe("address from a Google Maps pin", () => {
  const part = (long_name: string, ...types: string[]) => ({ long_name, types });
  const common = [part("Maisuma", "neighborhood", "political"), part("Kothi Bagh", "sublocality", "sublocality_level_1"), part("Srinagar", "locality", "political"), part("Jammu and Kashmir", "administrative_area_level_1"), part("190001", "postal_code")];
  it("puts the road first, then the neighbourhood and the city", () => {
    const place = summarizeGeocode([
      { types: ["plus_code"], formatted_address: "3RC5+VH Srinagar", address_components: [part("3RC5+VH", "plus_code")] },
      { types: ["street_address"], formatted_address: "Residency Road, Maisuma, Srinagar, Jammu and Kashmir 190001", place_id: "abc", address_components: [part("Residency Road", "route"), ...common] },
    ]);
    expect(place?.address).toBe("Residency Road, Maisuma, Srinagar");
    expect(place?.pinCode).toBe("190001");
    expect(place?.city).toBe("Srinagar");
    expect(place?.placeId).toBe("abc");
  });
  it("uses the most exact area names when there is no road name", () => {
    const place = summarizeGeocode([{ types: ["premise"], formatted_address: "31, Maisuma, Kothi Bagh, Srinagar", address_components: [part("31", "premise"), part("Unnamed Road", "route"), ...common] }]);
    expect(place?.address).toBe("Maisuma, Kothi Bagh, Srinagar");
  });
  it("gives no address when Google only returns a plus code", () => {
    expect(summarizeGeocode([{ types: ["plus_code"], formatted_address: "3RC5+VH Srinagar", address_components: [] }])).toBeNull();
  });
  it("sends the driver to the exact pin, not the written address", () => {
    expect(stopNavigationUrl({ lat: 34.0723814, lng: 74.8087903 })).toBe("https://www.google.com/maps/dir/?api=1&destination=34.0723814,74.8087903&travelmode=driving");
  });
});

import { newJarChargePaise, waterChargePaise } from "@/lib/pricing";
import { EMPTY_JAR_REMINDER, ORDER_KIND_LABEL, emptiesExpected, jarReminder, newJarsToDeliver, orderKind } from "@/lib/order-jars";

describe("new jar purchase and empty jar return", () => {
  const jarPrice = 25000; // ₹250, as set by the admin
  it("never charges for a jar on a refill-only order", () => {
    expect(orderTotalPaise(3, 0, jarPrice)).toBe(29700);
    expect(newJarChargePaise(0, jarPrice)).toBe(0);
  });
  it("adds the admin's jar price for each new jar, on top of the water", () => {
    expect(waterChargePaise(1)).toBe(9900);
    expect(newJarChargePaise(1, jarPrice)).toBe(25000);
    expect(orderTotalPaise(1, 1, jarPrice)).toBe(34900);
    expect(orderTotalPaise(3, 1, jarPrice)).toBe(54700);
  });
  it("refuses new jars without a configured price or beyond the jars ordered", () => {
    expect(() => orderTotalPaise(1, 1, 0)).toThrow();
    expect(() => orderTotalPaise(1, 2, jarPrice)).toThrow();
    const order = { customerName: "Saqib Ali", phone: "9622953994", address: "House 12, Residency Road", locality: "Rajbagh", pinCode: "190008", landmark: "", quantity: 1, newJars: 2, lat: 34.07, lng: 74.82 };
    expect(orderInputSchema.safeParse(order).success).toBe(false);
  });
  it("labels orders as refill, new jar purchase or mixed", () => {
    expect(ORDER_KIND_LABEL[orderKind({ quantity: 2, new_jar_quantity: 0 })]).toBe("REFILL ORDER");
    expect(ORDER_KIND_LABEL[orderKind({ quantity: 2, new_jar_quantity: 2 })]).toBe("NEW JAR PURCHASE");
    expect(ORDER_KIND_LABEL[orderKind({ quantity: 3, new_jar_quantity: 1 })]).toBe("MIXED ORDER");
  });
  it("expects one empty jar back for every refill and none for a new jar", () => {
    expect(emptiesExpected({ quantity: 4, new_jar_quantity: 0 })).toBe(4);
    expect(emptiesExpected({ quantity: 3, new_jar_quantity: 1 })).toBe(2);
    expect(emptiesExpected({ quantity: 2, new_jar_quantity: 2 })).toBe(0);
    expect(newJarsToDeliver({ quantity: 2, new_jar_quantity: 2, status: "placed" })).toBe(2);
    expect(newJarsToDeliver({ quantity: 2, new_jar_quantity: 2, status: "delivered" })).toBe(0);
  });
  it("reminds about empty jars only for refills", () => {
    expect(jarReminder({ quantity: 2, new_jar_quantity: 0 })).toEqual({ reminder: EMPTY_JAR_REMINDER, newJarNote: null });
    expect(jarReminder({ quantity: 1, new_jar_quantity: 1 }).reminder).toBeNull();
    expect(jarReminder({ quantity: 3, new_jar_quantity: 1 }).newJarNote).toBe("You do not need to return an empty jar for the new jar you are buying on this delivery.");
  });
});

describe("online payment", () => {
  it("leaves nothing for the driver to collect once an order is paid online", async () => {
    const { amountDuePaise } = await import("@/lib/payments");
    expect(amountDuePaise({ total_paise: 54700, payment_status: "paid" })).toBe(0);
  });
  it("collects the full total at the door when the online payment was not completed", async () => {
    const { amountDuePaise } = await import("@/lib/payments");
    expect(amountDuePaise({ total_paise: 54700, payment_status: "unpaid" })).toBe(54700);
  });
  it("offers online payment only while an unpaid order has not left with a driver", async () => {
    const { canPayOnline } = await import("@/lib/payments");
    expect(canPayOnline({ status: "placed", payment_status: "unpaid" })).toBe(true);
    expect(canPayOnline({ status: "out_for_delivery", payment_status: "unpaid" })).toBe(false);
    expect(canPayOnline({ status: "placed", payment_status: "paid" })).toBe(false);
  });
});
