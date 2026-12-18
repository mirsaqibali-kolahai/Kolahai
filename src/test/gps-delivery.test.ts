import { describe, expect, it, vi } from "vitest";
import { distributeGpsRoutes } from "@/lib/delivery-planner";

const factory = { lat: 34, lng: 74.9 };
const stops = Array.from({ length: 129 }, (_, i) => ({ id: String(i + 1), quantity: 1, lat: 34 + (i + 1) / 10000, lng: 74.9 }));
describe("128-stop GPS routes", () => {
  it("sequences 128 orders and keeps the 129th waiting without external calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const result = distributeGpsRoutes(factory, stops, [{ id: "driver", capacity: 128 }]);
      expect(result.routes[0]?.stops.map((s) => s.id)).toEqual(stops.slice(0, 128).map((s) => s.id));
      expect(result.unassigned.map((s) => s.id)).toEqual(["129"]);
      expect(result.routes[0]?.durationSeconds).toBe(0);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally { fetchSpy.mockRestore(); }
  });
  it("hits 128 jars at 64 two-jar orders, before the stop cap", () => {
    const result = distributeGpsRoutes(factory, stops.map((s) => ({ ...s, quantity: 2 })), [{ id: "driver", capacity: 128 }]);
    expect(result.routes[0]?.stops.length).toBe(64);
    expect(result.routes[0]?.stops.reduce((n, s) => n + s.quantity, 0)).toBe(128);
    expect(result.unassigned.length).toBe(65);
  });
  it("honours a smaller vehicle capacity", () => {
    expect(distributeGpsRoutes(factory, stops, [{ id: "driver", capacity: 80 }]).routes[0]?.stops.length).toBe(80);
  });
  it("does not exceed 128 jars even for a larger vehicle", () => {
    expect(distributeGpsRoutes(factory, stops, [{ id: "driver", capacity: 256 }]).routes[0]?.stops.length).toBe(128);
  });
  it("handles 350 stops across three drivers with no lost or duplicate orders", () => {
    const day = Array.from({ length: 350 }, (_, i) => ({ id: String(i), quantity: 1, lat: 34 + i / 10000, lng: 74.9 }));
    const result = distributeGpsRoutes(factory, day, ["a", "b", "c"].map((id) => ({ id, capacity: 128 })));
    expect(result.routes.map((r) => r.stops.length)).toEqual([128, 128, 94]);
    expect(new Set(result.routes.flatMap((r) => r.stops.map((s) => s.id))).size).toBe(350);
    expect(result.unassigned).toEqual([]);
  });
});
