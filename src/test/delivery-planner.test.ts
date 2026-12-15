import { describe, expect, it } from "vitest";
import { distributeRoutes, scheduledDeliveryDate, type RoadLeg } from "@/lib/delivery-planner";

describe("next-day scheduling in Srinagar", () => {
  it("schedules a pre-9 PM order for tomorrow, never today", () => {
    expect(scheduledDeliveryDate(new Date("2026-12-13T15:29:59Z"))).toBe("2026-12-14");
  });
  it("schedules an order at or after 9 PM for the next cycle", () => {
    expect(scheduledDeliveryDate(new Date("2026-12-13T15:30:00Z"))).toBe("2026-12-15");
  });
  it("honours the admin's custom cutoff", () => {
    expect(scheduledDeliveryDate(new Date("2026-12-13T14:30:00Z"), "20:00")).toBe("2026-12-15");
  });
  it("handles the year boundary", () => {
    expect(scheduledDeliveryDate(new Date("2026-12-31T15:31:00Z"))).toBe("2027-01-02");
  });
});

const stops = [1, 2, 3, 4].map((n) => ({ id: String(n), quantity: 2, lat: 34.1, lng: 74.8 }));
const matrix: RoadLeg[][] = Array.from({ length: 5 }, (_, i) => Array.from({ length: 5 }, (_, j) => ({ distanceMeters: i === 0 ? j * 100 : Math.abs(i - j) * 100, durationSeconds: 60 })));
describe("saved factory-start route planning", () => {
  it("starts at the factory and follows nearest actual road distance", () => {
    const result = distributeRoutes(stops, [{ id: "a", capacity: 8 }], matrix);
    expect(result.routes[0]?.stops.map((s) => s.id)).toEqual(["1", "2", "3", "4"]);
    expect(result.routes[0]?.distanceMeters).toBe(400);
  });
  it("distributes the batch across available drivers", () => {
    const result = distributeRoutes(stops, [{ id: "a", capacity: 4 }, { id: "b", capacity: 4 }], matrix);
    expect(result.routes.map((r) => r.stops.length)).toEqual([2, 2]);
    expect(result.unassigned).toEqual([]);
  });
  it("never exceeds vehicle jar capacity", () => {
    const result = distributeRoutes(stops, [{ id: "a", capacity: 3 }, { id: "b", capacity: 3 }], matrix);
    expect(result.routes.map((r) => r.stops.reduce((n, s) => n + s.quantity, 0))).toEqual([2, 2]);
    expect(result.unassigned.length).toBe(2);
  });
  it("leaves an unreachable customer waiting instead of inventing a road distance", () => {
    expect(distributeRoutes(stops.slice(0, 1), [{ id: "a", capacity: 10 }], [[null, null], [null, null]]).unassigned[0]?.id).toBe("1");
  });
});
import { dayHasRoom, firstDayWithRoom, fullyBookedMessage } from "@/lib/delivery-planner";
import { exportFileName, exportRow, EXPORT_HEADERS } from "@/lib/order-export";

describe("delivery day capacity", () => {
  const days = [{ date: "2026-12-16", remaining: 3 }, { date: "2026-12-17", remaining: 256 }];
  it("offers tomorrow while it has room for the order", () => {
    expect(firstDayWithRoom(days, 3)?.date).toBe("2026-12-16");
  });
  it("moves an order that does not fit tomorrow to the day after", () => {
    expect(dayHasRoom({ date: "2026-12-16", remaining: 0 }, 1)).toBe(false);
    expect(firstDayWithRoom(days, 4)?.date).toBe("2026-12-17");
  });
  it("shows the owner's fully booked notice", () => {
    expect(fullyBookedMessage("2026-12-15", "2026-12-16", "2026-12-17")).toBe("Tomorrow's delivery slots are fully booked. Delivery is available the day after tomorrow. Would you like to proceed?");
  });
});

describe("daily order Excel export", () => {
  it("names the file after the delivery date", () => {
    expect(exportFileName("2026-12-16")).toBe("Kolahai_Orders_16_December_2026.xlsx");
  });
  it("writes one row with the 14 requested columns", () => {
    const row = exportRow({ order_number: "KB-000008", customer_name: "Saqib Ali", phone: "9622953994", address: "House 12, Rajbagh, Srinagar", locality: "Rajbagh", pin_code: "190008", landmark: "Masjid", quantity: 4, total_paise: 39600, status: "placed", delivery_date: "2026-12-16" }, "business");
    expect(row).toHaveLength(EXPORT_HEADERS.length);
    expect(EXPORT_HEADERS).toHaveLength(14);
    expect(row).toEqual(["KB-000008", "Saqib Ali", "9622953994", "House 12, Rajbagh, Srinagar, near Masjid", "Rajbagh", "190008", "Business", "20 L water jar", 4, 396, "Pay on delivery", "Scheduled", "16 December 2026", ""]);
  });
});
