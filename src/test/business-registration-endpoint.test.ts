import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return chain;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import { completeBusinessRegistration } from "@/lib/profile.functions";

const location = { lat: 34.08, lng: 74.8, address: "Rajbagh, Srinagar", locality: "Rajbagh", city: "Srinagar", pinCode: "190008", formattedAddress: "Rajbagh, Srinagar", placeId: null, components: [] };
const details = { customerType: "business", businessName: "Hotel Dal View", contactName: "Bilal", phone: "9622953994", address: "Rajbagh, Srinagar", monthlyConsumption: 30, location };
type Patch = Record<string, unknown>;
type TestContext = { userId: string; supabase: unknown };
const handler = completeBusinessRegistration as unknown as (args: { context: TestContext }) => Promise<{ ok: boolean; error?: string }>;

describe("verified business profile completion", () => {
  let roles: { role: string }[];
  let confirmed: string | null;
  let metadata: Record<string, unknown>;
  let saved: Patch | null;
  let currentType: string | null;
  let filters: [string, unknown][];
  let open: boolean;
  let zoneError: boolean;
  let addressError: boolean;
  let addressCalls: Patch[];
  const context = () => ({ userId: "customer-1", supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "customer-1", email_confirmed_at: confirmed, user_metadata: metadata } }, error: null }) },
    rpc: async (name: string, args: Patch) => {
      if (name === "delivery_point_open") return { data: open, error: zoneError ? { message: "unavailable" } : null };
      addressCalls.push(args);
      return { data: "address-1", error: addressError ? { message: "unavailable" } : null };
    },
    from: (table: string) => table === "user_roles" ? { select: () => ({ eq: async () => ({ data: roles, error: null }) }) } : {
      select: () => ({ eq: () => ({ single: async () => ({ data: { customer_type: currentType }, error: null }) }) }),
      update: (patch: Patch) => ({ eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return { is: async (column: string, value: unknown) => {
          filters.push([column, value]);
          if (currentType === null) { saved = patch; currentType = String(patch["customer_type"]); }
          return { error: null };
        } };
      } }),
    },
  } });
  beforeEach(() => {
    roles = []; confirmed = "2027-01-02"; metadata = { kolahai_business_registration: details };
    saved = null; currentType = null; filters = []; open = true; zoneError = false; addressError = false; addressCalls = [];
  });
  it("requires email verification before any profile or address write", async () => {
    confirmed = null;
    expect((await handler({ context: context() })).ok).toBe(false);
    expect(saved).toBeNull(); expect(addressCalls).toEqual([]);
  });
  it("rejects staff rather than converting an admin or driver", async () => {
    for (const role of ["admin", "driver"]) {
      roles = [{ role }];
      expect((await handler({ context: context() })).ok).toBe(false);
      expect(saved).toBeNull(); expect(addressCalls).toEqual([]);
    }
  });
  it("rejects incomplete metadata rather than submitting an empty business", async () => {
    metadata = { kolahai_business_registration: { ...details, contactName: "" } };
    expect((await handler({ context: context() })).ok).toBe(false);
    expect(saved).toBeNull();
  });
  it("requires the map pin even when an address was typed", async () => {
    const { location: _location, ...typedOnly } = details;
    metadata = { kolahai_business_registration: typedOnly };
    expect((await handler({ context: context() })).ok).toBe(false);
    expect(saved).toBeNull(); expect(addressCalls).toEqual([]);
  });
  it("rechecks active delivery coverage after verification", async () => {
    open = false;
    expect(await handler({ context: context() })).toEqual(expect.objectContaining({ ok: false, error: expect.stringContaining("don't deliver") }));
    expect(saved).toBeNull(); expect(addressCalls).toEqual([]);
  });
  it("does not submit the business if checking coverage fails", async () => {
    zoneError = true;
    expect((await handler({ context: context() })).ok).toBe(false);
    expect(saved).toBeNull(); expect(addressCalls).toEqual([]);
  });
  it("does not submit the business if saving its pin fails", async () => {
    addressError = true;
    expect((await handler({ context: context() })).ok).toBe(false);
    expect(saved).toBeNull();
  });
  it("writes only editable fields for the authenticated account and ignores forged approval", async () => {
    metadata = { kolahai_business_registration: { ...details, address: "Forged typed address", business_approval_status: "approved", user_id: "someone-else", role: "admin" } };
    expect((await handler({ context: context() })).ok).toBe(true);
    expect(saved).toEqual({ customer_type: "business", business_name: "Hotel Dal View", contact_name: "Bilal", phone: "9622953994", address: location.address, landmark: "", gst_number: "", monthly_consumption: 30 });
    expect(filters).toEqual([["user_id", "customer-1"], ["customer_type", null]]);
    expect(addressCalls).toEqual([{ _id: null, _label: "Business", _address: location.address, _locality: location.locality, _pin_code: location.pinCode, _landmark: "", _lat: location.lat, _lng: location.lng, _formatted_address: location.formattedAddress, _city: location.city, _place_id: null, _address_components: [] }]);
  });
  it("cannot overwrite existing profiles or default pins on retries", async () => {
    for (const type of ["residential", "business"]) {
      currentType = type;
      // One email, one account type: a residential account is refused, a business one is already done.
      expect((await handler({ context: context() })).ok).toBe(type === "business");
      expect(saved).toBeNull(); expect(addressCalls).toEqual([]);
    }
    currentType = null;
    await handler({ context: context() });
    const original = saved;
    metadata = { kolahai_business_registration: { ...details, businessName: "Changed draft" } };
    await handler({ context: context() });
    expect(saved).toBe(original); expect(addressCalls).toHaveLength(1);
  });
});
