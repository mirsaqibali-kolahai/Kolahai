import { beforeEach, describe, expect, it, vi } from "vitest";

// Exercise the real application handler, with no live account or database writes.
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return chain;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import { completeBusinessRegistration } from "@/lib/profile.functions";

const details = { customerType: "business", businessName: "Hotel Dal View", contactName: "Bilal", phone: "9622953994", address: "Rajbagh, Srinagar", monthlyConsumption: 30 };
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
  const context = () => ({ userId: "customer-1", supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "customer-1", email_confirmed_at: confirmed, user_metadata: metadata } }, error: null }) },
    from: (table: string) => table === "user_roles" ? { select: () => ({ eq: async () => ({ data: roles, error: null }) }) } : {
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
    saved = null; currentType = null; filters = [];
  });
  it("requires email verification before any profile write", async () => {
    confirmed = null;
    expect((await handler({ context: context() })).ok).toBe(false);
    expect(saved).toBeNull();
  });
  it("rejects staff rather than converting an admin or driver", async () => {
    for (const role of ["admin", "driver"]) {
      roles = [{ role }];
      expect((await handler({ context: context() })).ok).toBe(false);
      expect(saved).toBeNull();
    }
  });
  it("rejects incomplete metadata rather than submitting an empty business", async () => {
    metadata = { kolahai_business_registration: { ...details, contactName: "" } };
    expect((await handler({ context: context() })).ok).toBe(false);
    expect(saved).toBeNull();
  });
  it("writes only editable fields for the authenticated account and ignores forged approval", async () => {
    metadata = { kolahai_business_registration: { ...details, business_approval_status: "approved", user_id: "someone-else", role: "admin" } };
    expect((await handler({ context: context() })).ok).toBe(true);
    expect(saved).toEqual({ customer_type: "business", business_name: "Hotel Dal View", contact_name: "Bilal", phone: "9622953994", address: "Rajbagh, Srinagar", landmark: "", gst_number: "", monthly_consumption: 30 });
    expect(filters).toEqual([["user_id", "customer-1"], ["customer_type", null]]);
  });
  it("cannot overwrite an existing residential or business profile on retries", async () => {
    for (const type of ["residential", "business"]) {
      currentType = type;
      expect((await handler({ context: context() })).ok).toBe(true);
      expect(saved).toBeNull();
    }
    currentType = null;
    await handler({ context: context() });
    const original = saved;
    metadata = { kolahai_business_registration: { ...details, businessName: "Changed draft" } };
    await handler({ context: context() });
    expect(saved).toBe(original);
  });
});