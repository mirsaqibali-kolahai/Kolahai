import { describe, expect, it } from "vitest";
import { distributeRoutes } from "@/lib/delivery-planner";
import { groupStopsByZone, isDeliverable, pointInBoundary, searchBounds, zoneStatus, type ZoneArea } from "@/lib/zones";

// A rough outline of Srinagar city that leaves out the Sindh valley towards Kangan.
const srinagar: ZoneArea = {
  id: "srinagar",
  boundary: [
    { lat: 33.99, lng: 74.72 },
    { lat: 34.15, lng: 74.72 },
    { lat: 34.18, lng: 74.89 },
    { lat: 34.07, lng: 74.96 },
    { lat: 33.99, lng: 74.9 },
  ],
};
const pulwama: ZoneArea = { id: "pulwama", boundary: [{ lat: 33.84, lng: 74.86 }, { lat: 33.9, lng: 74.86 }, { lat: 33.9, lng: 74.94 }, { lat: 33.84, lng: 74.94 }] };
const lalChowk = { lat: 34.0722, lng: 74.8096 };
// The pin of the order that was wrongly accepted near Kangan, Ganderbal.
const kangan = { lat: 34.2319, lng: 74.9731 };
const pulwamaTown = { lat: 33.87, lng: 74.9 };

describe("delivery zone boundary", () => {
  it("keeps Lal Chowk inside the Srinagar zone and the Kangan pin outside it", () => {
    expect(pointInBoundary(lalChowk, srinagar.boundary)).toBe(true);
    expect(pointInBoundary(kangan, srinagar.boundary)).toBe(false);
  });
  it("needs at least three corners", () => {
    expect(pointInBoundary(lalChowk, srinagar.boundary.slice(0, 2))).toBe(false);
  });
});

describe("where orders are accepted", () => {
  it("accepts anywhere in Srinagar until the first zone exists", () => {
    expect(isDeliverable({ zoned: false, zones: [] }, lalChowk)).toBe(true);
    expect(isDeliverable({ zoned: false, zones: [] }, pulwamaTown)).toBe(false);
  });
  it("accepts only pins inside an active zone once zones exist", () => {
    const map = { zoned: true, zones: [srinagar] };
    expect(isDeliverable(map, lalChowk)).toBe(true);
    expect(isDeliverable(map, kangan)).toBe(false);
    expect(isDeliverable(map, pulwamaTown)).toBe(false);
    expect(isDeliverable({ zoned: true, zones: [srinagar, pulwama] }, pulwamaTown)).toBe(true);
  });
  it("accepts nothing while every zone is inactive", () => {
    expect(isDeliverable({ zoned: true, zones: [] }, lalChowk)).toBe(false);
    expect(searchBounds({ zoned: true, zones: [] })).toBeNull();
  });
});

describe("zone status", () => {
  const driver = { available: true, capacity_jars: 128, ready: true };
  it("treats a zone without a driver as inactive, even when switched on", () => {
    expect(zoneStatus({ enabled: true, driver_email: null }, undefined)).toBe("no_driver");
  });
  it("is active with an assigned, available driver", () => {
    expect(zoneStatus({ enabled: true, driver_email: "d@example.com" }, driver)).toBe("active");
  });
  it("can be disabled by the admin while a driver is assigned", () => {
    expect(zoneStatus({ enabled: false, driver_email: "d@example.com" }, driver)).toBe("disabled");
  });
  it("is inactive while its driver is unavailable or has no vehicle capacity", () => {
    expect(zoneStatus({ enabled: true, driver_email: "d@example.com" }, { ...driver, available: false })).toBe("driver_unavailable");
    expect(zoneStatus({ enabled: true, driver_email: "d@example.com" }, { ...driver, capacity_jars: null })).toBe("driver_unavailable");
  });
});

describe("routes per zone", () => {
  it("gives every order of a zone to that zone and leaves other orders waiting", () => {
    const stops = [
      { id: "a", ...lalChowk, zoneId: "srinagar" },
      { id: "b", ...pulwamaTown, zoneId: "pulwama" },
      // Booked before zones existed: joins the zone its pin lies in.
      { id: "c", ...lalChowk, zoneId: null },
      // Booked in a zone that is not taking part today.
      { id: "d", ...lalChowk, zoneId: "switched-off" },
      { id: "e", ...kangan, zoneId: null },
    ];
    const { byZone, waiting } = groupStopsByZone(stops, [srinagar, pulwama]);
    expect(byZone.get("srinagar")?.map((s) => s.id)).toEqual(["a", "c"]);
    expect(byZone.get("pulwama")?.map((s) => s.id)).toEqual(["b"]);
    expect(waiting.map((s) => s.id)).toEqual(["d", "e"]);
  });
  it("never loads the zone's driver beyond the vehicle's 128 jars", () => {
    const stops = Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, lat: 34.07 + i * 0.001, lng: 74.8, quantity: 20 }));
    const leg = { distanceMeters: 1000, durationSeconds: 120 };
    const matrix = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => leg));
    const plan = distributeRoutes(stops, [{ id: "driver-4", capacity: 128 }], matrix);
    expect(plan.routes).toHaveLength(1);
    expect(plan.routes[0]?.stops.reduce((sum, s) => sum + s.quantity, 0)).toBe(120);
    expect(plan.unassigned).toHaveLength(1);
  });
});
