import { describe, expect, it } from "vitest";
import { customerProfileSchema } from "@/lib/profile-schema";

const base = { phone: "9622953994", address: "House 12, Rajbagh, Srinagar", landmark: "" };

describe("customer onboarding", () => {
  it("accepts a residential customer with a name", () => {
    expect(customerProfileSchema.safeParse({ ...base, customerType: "residential", customerName: "Saqib Ali" }).success).toBe(true);
  });
  it("requires the customer name for residential customers", () => {
    expect(customerProfileSchema.safeParse({ ...base, customerType: "residential", customerName: "" }).success).toBe(false);
  });
  it("requires both business name and contact person for business customers", () => {
    expect(customerProfileSchema.safeParse({ ...base, customerType: "business", businessName: "Hotel Dal View", contactName: "Bilal" }).success).toBe(true);
    expect(customerProfileSchema.safeParse({ ...base, customerType: "business", businessName: "Hotel Dal View", contactName: "" }).success).toBe(false);
    expect(customerProfileSchema.safeParse({ ...base, customerType: "business", businessName: "", contactName: "Bilal" }).success).toBe(false);
  });
  it("rejects a missing customer type, mobile number or address", () => {
    expect(customerProfileSchema.safeParse({ ...base, customerName: "Saqib Ali" }).success).toBe(false);
    expect(customerProfileSchema.safeParse({ ...base, phone: "12345", customerType: "residential", customerName: "Saqib Ali" }).success).toBe(false);
    expect(customerProfileSchema.safeParse({ ...base, address: "", customerType: "residential", customerName: "Saqib Ali" }).success).toBe(false);
  });
});
