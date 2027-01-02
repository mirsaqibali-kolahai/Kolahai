import { describe, expect, it } from "vitest";
import { businessRegistrationSchema, registrationDetails, businessStatus } from "@/lib/business-registration";
const details = { customerType: "business", businessName: "Hotel Dal View", contactName: "Bilal", phone: "9622953994", address: "Rajbagh, Srinagar", gstNumber: "", monthlyConsumption: 30, location: { lat: 34.08, lng: 74.8, address: "Rajbagh, Srinagar", locality: "Rajbagh", city: "Srinagar", pinCode: "190008", formattedAddress: "Rajbagh, Srinagar", placeId: null, components: [] } };
const email = "business@example.com";
describe("business registration", () => {
  it("requires business and contact names together with an email and no password", () => {
    expect(businessRegistrationSchema.safeParse({ details, email }).success).toBe(true);
    for (const key of ["businessName", "contactName"]) expect(businessRegistrationSchema.safeParse({ details: { ...details, [key]: "" }, email }).success).toBe(false);
    expect(businessRegistrationSchema.safeParse({ details, email: "invalid" }).success).toBe(false);
  });
  it("requires a confirmed map location, not just a typed address", () => {
    const { location: _location, ...typedOnly } = details;
    expect(businessRegistrationSchema.safeParse({ details: typedOnly, email }).success).toBe(false);
    expect(businessRegistrationSchema.safeParse({ details: { ...details, location: { ...details.location, lat: 100 } }, email }).success).toBe(false);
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