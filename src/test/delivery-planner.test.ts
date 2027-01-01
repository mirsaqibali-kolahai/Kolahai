import { describe, expect, it } from "vitest";
import { distributeRoutes, localDeliveryDate, scheduledDeliveryDate, type RoadLeg } from "@/lib/delivery-planner";

describe("next-day scheduling in Srinagar", () => {
  it("schedules an order just before 11:45 PM for tomorrow, never today", () => {
    expect(scheduledDeliveryDate(new Date("2026-12-13T18:14:59Z"))).toBe("2026-12-14");
  });
  it("schedules an order exactly at 11:45 PM for the following cycle", () => {
    expect(scheduledDeliveryDate(new Date("2026-12-13T18:15:00Z"))).toBe("2026-12-15");
  });
  it("keeps orders after cutoff out of the closed cycle", () => {
    expect(scheduledDeliveryDate(new Date("2026-12-13T18:29:59Z"))).toBe("2026-12-15");
  });
  it("uses the new Srinagar date at midnight for route preparation", () => {
    expect(localDeliveryDate(new Date("2026-12-13T18:30:00Z"))).toBe("2026-12-14");
    expect(scheduledDeliveryDate(new Date("2026-12-13T18:30:00Z"))).toBe("2026-12-15");
  });
  it("honours the admin's custom cutoff", () => {
    expect(scheduledDeliveryDate(new Date("2026-12-13T14:30:00Z"), "20:00")).toBe("2026-12-15");
  });
  it("handles the year boundary", () => {
    expect(scheduledDeliveryDate(new Date("2026-12-31T18:15:00Z"))).toBe("2027-01-02");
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
import { bookingWindowDays, dayHasRoom, firstDayWithRoom, fullyBookedMessage } from "@/lib/delivery-planner";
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

describe("holiday dates in the booking window", () => {
  it("shows 3 January as unavailable without removing the next open dates", () => {
    const dates = bookingWindowDays([
      { date: "2027-01-02", remaining: 20 },
      { date: "2027-01-04", remaining: 20 },
      { date: "2027-01-05", remaining: 20 },
      { date: "2027-01-06", remaining: 20 },
    ], ["2027-01-03"]);
    expect(dates.map((d) => d.date)).toEqual(["2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05"]);
    const holiday = dates.find((d) => d.date === "2027-01-03");
    expect(holiday).toEqual({ date: "2027-01-03", remaining: 0, holiday: true });
    expect(holiday && dayHasRoom(holiday, 1)).toBe(false);
  });
  it("keeps leading and consecutive holidays visible even with a stale availability result", () => {
    const dates = bookingWindowDays([
      { date: "2027-01-03", remaining: null },
      { date: "2027-01-05", remaining: 10 },
    ], ["2027-01-03", "2027-01-04", "2027-01-04"]);
    expect(dates.map((d) => [d.date, d.holiday])).toEqual([["2027-01-03", true], ["2027-01-04", true], ["2027-01-05", false]]);
    expect(firstDayWithRoom(dates, 1)?.date).toBe("2027-01-05");
  });
  it("shows closed dates when no open dates are returned", () => {
    const dates = bookingWindowDays([], ["2027-01-03"]);
    expect(dates).toEqual([{ date: "2027-01-03", remaining: 0, holiday: true }]);
    expect(firstDayWithRoom(dates, 1)).toBeNull();
  });
});

describe("daily order Excel export", () => {
  it("names the file after the delivery date", () => {
    expect(exportFileName("2026-12-16")).toBe("Kolahai_Orders_16_December_2026.xlsx");
  });
  it("writes one row per order with the jar breakdown", () => {
    const base = { order_number: "KB-000008", customer_name: "Saqib Ali", phone: "9622953994", address: "House 12, Rajbagh, Srinagar", locality: "Rajbagh", pin_code: "190008", landmark: "Masjid", status: "placed", delivery_date: "2026-12-16", payment_status: "unpaid" };
    const row = exportRow({ ...base, quantity: 4, new_jar_quantity: 0, new_jar_unit_price_paise: 0, total_paise: 39600 }, "business", "KC-000007");
    expect(row).toHaveLength(EXPORT_HEADERS.length);
    expect(row).toEqual(["KB-000008", "KC-000007", "Saqib Ali", "9622953994", "House 12, Rajbagh, Srinagar, near Masjid", "Rajbagh", "190008", "Business", "REFILL ORDER", "4 water refills", 4, 4, 0, 4, 0, 396, "Pay on delivery", "Scheduled", "16 December 2026", ""]);
    const mixed = exportRow({ ...base, quantity: 3, new_jar_quantity: 1, new_jar_unit_price_paise: 25000, total_paise: 54700 }, "residential");
    expect(exportRow({ ...base, quantity: 1, new_jar_quantity: 0, new_jar_unit_price_paise: 0, total_paise: 9900, payment_status: "paid" }, null)[16]).toBe("Paid online");
    expect(mixed.slice(8, 16)).toEqual(["MIXED ORDER", "2 water refills + 1 new jar with water", 3, 2, 1, 2, 250, 547]);
  });
});
import { cyclePhase, emptyCycle, formatCountdown, isCycleReadOnly, nextDeliveryDate, pendingDelivery } from "@/lib/delivery-cycles";
import { exportOrder } from "@/lib/order-export";

describe("delivery cycles on the admin dashboard", () => {
  // Before the 9 PM cutoff on 15 Dec, the cycle taking orders is the 16 Dec delivery.
  const active = "2026-12-16";
  const today = "2026-12-15";
  it("places an order by its delivery date, not the day it was booked", () => {
    expect(cyclePhase("2026-12-16", active, today)).toBe("active");
    expect(cyclePhase("2026-12-18", active, today)).toBe("upcoming");
  });
  it("after the cutoff, tomorrow's cycle is closed but still being delivered", () => {
    expect(cyclePhase("2026-12-16", "2026-12-17", today)).toBe("delivering");
    expect(isCycleReadOnly("delivering")).toBe(false);
  });
  it("keeps cycles whose delivery day is over as read-only records", () => {
    expect(cyclePhase("2026-12-14", active, today)).toBe("past");
    expect(isCycleReadOnly("past")).toBe(true);
    expect(isCycleReadOnly("active")).toBe(false);
  });
  it("starts a new cycle with the bookings it already has, never forced to zero", () => {
    const next = { ...emptyCycle("2026-12-17"), total: 15, confirmed: 15, scheduled: 15, jars: 31 };
    expect(cyclePhase(next.date, "2026-12-17", today)).toBe("active");
    expect(next.total).toBe(15);
    expect(emptyCycle("2026-12-19").total).toBe(0);
  });
  it("counts cancelled orders in their cycle but not as pending delivery", () => {
    const c = { ...emptyCycle(active), total: 30, confirmed: 28, scheduled: 20, onTheWay: 5, delivered: 3, cancelled: 2 };
    expect(pendingDelivery(c)).toBe(25);
    expect(c.confirmed + c.cancelled).toBe(c.total);
  });
  it("shows the next delivery date as the earliest day with jars still to deliver", () => {
    const cycles = [{ ...emptyCycle("2026-12-15"), delivered: 4 }, { ...emptyCycle("2026-12-16"), scheduled: 10 }, { ...emptyCycle("2026-12-18"), scheduled: 1 }];
    expect(nextDeliveryDate(cycles, today, active)).toBe("2026-12-16");
    expect(nextDeliveryDate([], today, active)).toBe(active);
  });
  it("formats the time left until the cutoff", () => {
    expect(formatCountdown(2 * 3600_000 + 3 * 60_000)).toBe("2 h 3 min");
    expect(formatCountdown(61_000)).toBe("1 min 1 s");
    expect(formatCountdown(-5)).toBe("0 s");
  });
  it("exports every order of the cycle, cancelled ones last", () => {
    expect(exportOrder([{ status: "cancelled", n: 1 }, { status: "placed", n: 2 }, { status: "delivered", n: 3 }]).map((o) => o.n)).toEqual([2, 3, 1]);
  });
});
