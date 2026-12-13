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