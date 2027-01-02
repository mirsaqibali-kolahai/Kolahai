import { describe, expect, it } from "vitest";
import { businessRegistrationSchema, registrationDetails, businessStatus } from "@/lib/business-registration";
const details = { customerType: "business", businessName: "Hotel Dal View", contactName: "Bilal", phone: "9622953994", address: "Rajbagh, Srinagar", gstNumber: "", monthlyConsumption: 30 };
const credentials = { email: "business@example.com", password: "test-only-password" };
describe("business registration", () => {
  it("requires business and contact names together with email and password", () => {
    expect(businessRegistrationSchema.safeParse({ details, credentials }).success).toBe(true);
    for (const key of ["businessName", "contactName"]) expect(businessRegistrationSchema.safeParse({ details: { ...details, [key]: "" }, credentials }).success).toBe(false);
    expect(businessRegistrationSchema.safeParse({ details, credentials: { ...credentials, email: "invalid" } }).success).toBe(false);
  });
  it("does not accept residential input as business registration", () => {
    expect(registrationDetails({ kolahai_business_registration: { ...details, customerType: "residential", customerName: "Bilal" } })).toBeNull();
  });
  it("discards user-supplied approval and role fields", () => {
    const result = registrationDetails({ kolahai_business_registration: { ...details, business_approval_status: "approved", role: "admin" } });
    expect(result).toEqual(expect.objectContaining({ businessName: "Hotel Dal View" }));
    expect(result).not.toHaveProperty("business_approval_status");
    expect(result).not.toHaveProperty("role");
  });
  it("unknown or missing status never presents approval", () => {
    expect(businessStatus(null).title).toBe("Waiting for approval");
    expect(businessStatus("invalid").title).toBe("Waiting for approval");
    expect(businessStatus("approved").title).toBe("Business account approved");
    expect(businessStatus("rejected").title).toBe("Business registration rejected");
  });
});