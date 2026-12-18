import { describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({ saved: null as null | { _routes: { orderIds: string[]; distanceSource: string }[] } }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (table: string) => {
    let head = false;
    let start = 0;
    let end = 127;
    const query = {
      select: (_columns: string, options?: { head?: boolean }) => { head = options?.head ?? false; return query; },
      eq: () => query, is: () => query, lte: () => query, neq: () => query, order: () => query, limit: () => query,
      range: (a: number, b: number) => { start = a; end = b; return query; },
      single: () => Promise.resolve({ data: { factory_lat: 34, factory_lng: 74.9 }, error: null }),
      then: (resolve: (value: unknown) => unknown) => {
        const rows = table === "orders" ? Array.from({ length: 129 }, (_, i) => ({ id: String(i + 1), quantity: 1, lat: 34 + i / 10000, lng: 74.9, zone_id: "zone" })).slice(start, end + 1)
          : table === "driver_emails" ? [{ email: "fixture@example.com", capacity_jars: 128, available: true }]
          : table === "user_roles" ? [{ user_id: "driver" }] : [];
        return Promise.resolve({ data: head ? null : rows, count: table === "orders" ? 129 : 1, error: null }).then(resolve);
      },
    };
    return query;
  },
  rpc: (name: string, args?: { _routes: { orderIds: string[]; distanceSource: string }[] }) => {
    const data = name === "begin_delivery_batch" ? "lease"
      : name === "delivery_available_drivers" ? [{ email: "fixture@example.com", user_id: "driver" }]
      : name === "delivery_active_zone_rows" ? [{ id: "zone", name: "Fixture zone", capacity: 128, driver_id: "driver", boundary: [{ lat: 33, lng: 74 }, { lat: 35, lng: 74 }, { lat: 35, lng: 76 }, { lat: 33, lng: 76 }] }] : 1;
    if (name === "finish_delivery_batch" && args) fixture.saved = args;
    return Promise.resolve({ data, error: null });
  },
} }));
import { generateDailyRoutes } from "@/lib/delivery-generation.server";
describe("nightly GPS generator", () => {
  it("reads all 129 stops over multiple pages, saves 128 to the zone driver and reports one waiting", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const result = await generateDailyRoutes();
      expect(fixture.saved?._routes).toHaveLength(1);
      expect(fixture.saved?._routes[0]?.orderIds).toHaveLength(128);
      expect(fixture.saved?._routes[0]?.distanceSource).toBe("gps_estimate");
      expect(result.message).toContain("1 orders remain waiting");
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally { fetchSpy.mockRestore(); }
  });
});
