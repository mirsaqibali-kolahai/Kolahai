import { describe, expect, it } from "vitest";
import { BUSINESS_MAX_JARS, JAR_PRICE_PAISE, MAX_JARS, businessOrderTotalPaise, businessUnitPricePaise, orderTotalPaise, type BusinessPriceTier } from "@/lib/pricing";
import { orderInputSchema } from "@/lib/order-schema";
import { customerProfileSchema } from "@/lib/profile-schema";
import { WALLET_MAX_TOPUP_PAISE, WALLET_MIN_TOPUP_PAISE, walletTopupSchema } from "@/lib/wallet";
import { emailNeedsRetry } from "@/lib/business-approval-queries";
import { APPROVAL_EMAIL_SUPPRESSED } from "@/lib/business-approval-email";

// The owner's business prices (2 Jan 2027), as stored in the database.
const TIERS: BusinessPriceTier[] = [
  { min_jars: 1, max_jars: 5, unit_price_paise: 9900 },
  { min_jars: 6, max_jars: 10, unit_price_paise: 8900 },
  { min_jars: 11, max_jars: null, unit_price_paise: 7900 },
];
const NEW_JAR = 24900;

describe("business water price, by the quantity of one order", () => {
  it.each([[1, 9900], [5, 9900], [6, 8900], [10, 8900], [11, 7900], [15, 7900], [20, 7900], [50, 7900], [128, 7900]])("%i jars cost ₹%i paise per jar", (quantity, price) => {
    expect(businessUnitPricePaise(quantity, TIERS)).toBe(price);
  });
  it("refuses zero, fractions and more than 128 jars", () => {
    expect(() => businessUnitPricePaise(0, TIERS)).toThrow();
    expect(() => businessUnitPricePaise(2.5, TIERS)).toThrow();
    expect(() => businessUnitPricePaise(129, TIERS)).toThrow();
  });
  it("refuses a quantity no price step covers instead of guessing a price", () => {
    expect(() => businessUnitPricePaise(7, [TIERS[0] as BusinessPriceTier])).toThrow();
    expect(() => businessUnitPricePaise(3, [])).toThrow();
  });
});

describe("order totals: water and new jars are charged independently", () => {
  it("business: 10 jars at ₹89 with 3 new jars at ₹249 is ₹1,637", () => {
    expect(businessOrderTotalPaise(10, businessUnitPricePaise(10, TIERS), 3, NEW_JAR)).toBe(163700);
  });
  it("business: 128 refills at ₹79 is ₹10,112, with no jar charge", () => {
    expect(businessOrderTotalPaise(128, businessUnitPricePaise(128, TIERS))).toBe(1011200);
  });
  it("business: the new jar price is ₹249 whatever the water price", () => {
    expect(businessOrderTotalPaise(20, 7900, 20, NEW_JAR) - businessOrderTotalPaise(20, 7900)).toBe(20 * NEW_JAR);
    expect(businessOrderTotalPaise(2, 9900, 2, NEW_JAR) - businessOrderTotalPaise(2, 9900)).toBe(2 * NEW_JAR);
  });
  it("business: refuses more new jars than jars ordered, or new jars without a jar price", () => {
    expect(() => businessOrderTotalPaise(3, 9900, 4, NEW_JAR)).toThrow();
    expect(() => businessOrderTotalPaise(3, 9900, 1, 0)).toThrow();
  });
  it("home customers pay ₹99 per jar at every quantity and stay limited to 20 jars", () => {
    expect(JAR_PRICE_PAISE).toBe(9900);
    expect(MAX_JARS).toBe(20);
    for (const quantity of [1, 6, 10, 11, 20]) expect(orderTotalPaise(quantity)).toBe(quantity * 9900);
    expect(orderTotalPaise(10, 3, NEW_JAR)).toBe(10 * 9900 + 3 * NEW_JAR);
    expect(() => orderTotalPaise(21)).toThrow();
  });
});

describe("order request", () => {
  const order = { customerName: "Hotel Dal View", phone: "9622953994", address: "Boulevard Road, Srinagar", locality: "Dalgate", city: "Srinagar", pinCode: "190001", formattedAddress: "Boulevard Road, Srinagar 190001", placeId: null, components: [], landmark: "", quantity: 1, newJars: 0, lat: 34.07, lng: 74.82 };
  it("accepts up to 128 jars (the server and database keep home customers at 20) and refuses 129", () => {
    expect(BUSINESS_MAX_JARS).toBe(128);
    expect(orderInputSchema.safeParse({ ...order, quantity: 128 }).success).toBe(true);
    expect(orderInputSchema.safeParse({ ...order, quantity: 129 }).success).toBe(false);
  });
  it("accepts wallet as a way to pay and still defaults to paying the driver", () => {
    expect(orderInputSchema.parse({ ...order, paymentMethod: "wallet" }).paymentMethod).toBe("wallet");
    expect(orderInputSchema.parse(order).paymentMethod).toBe("cod");
    expect(orderInputSchema.safeParse({ ...order, paymentMethod: "credit" }).success).toBe(false);
  });
});

describe("wallet recharge", () => {
  it("allows ₹100 to ₹50,000 per recharge", () => {
    expect(WALLET_MIN_TOPUP_PAISE).toBe(10000);
    expect(WALLET_MAX_TOPUP_PAISE).toBe(5000000);
    expect(walletTopupSchema.safeParse({ amountPaise: 10000 }).success).toBe(true);
    expect(walletTopupSchema.safeParse({ amountPaise: 5000000 }).success).toBe(true);
  });
  it("refuses ₹99, ₹50,001 and fractions of a paisa", () => {
    expect(walletTopupSchema.safeParse({ amountPaise: 9900 }).success).toBe(false);
    expect(walletTopupSchema.safeParse({ amountPaise: 5000100 }).success).toBe(false);
    expect(walletTopupSchema.safeParse({ amountPaise: 10000.5 }).success).toBe(false);
  });
});

describe("business registration details", () => {
  const business = { customerType: "business", businessName: "Hotel Dal View", contactName: "Bilal", phone: "9622953994", address: "Boulevard Road, Srinagar", landmark: "" };
  it("still requires the contact person's name", () => {
    expect(customerProfileSchema.safeParse({ ...business, contactName: "" }).success).toBe(false);
  });
  it("GST number is optional, and must be a valid 15-character GSTIN when given", () => {
    expect(customerProfileSchema.safeParse(business).success).toBe(true);
    expect(customerProfileSchema.safeParse({ ...business, gstNumber: "" }).success).toBe(true);
    expect(customerProfileSchema.safeParse({ ...business, gstNumber: "01ABCDE1234F1Z5" }).success).toBe(true);
    expect(customerProfileSchema.safeParse({ ...business, gstNumber: "01abcde1234f1z5" }).success).toBe(true);
    expect(customerProfileSchema.safeParse({ ...business, gstNumber: "GST12345" }).success).toBe(false);
  });
  it("monthly consumption is optional and must be a whole number of jars", () => {
    expect(customerProfileSchema.safeParse({ ...business, monthlyConsumption: 200 }).success).toBe(true);
    expect(customerProfileSchema.safeParse({ ...business, monthlyConsumption: 0 }).success).toBe(false);
    expect(customerProfileSchema.safeParse({ ...business, monthlyConsumption: 12.5 }).success).toBe(false);
  });
});

describe("decision email tracking", () => {
  it("an email that failed or is still waiting needs a retry; a sent one does not", () => {
    expect(emailNeedsRetry({ notice: { id: "n", status: "failed", attempts: 1, error: "Sender not configured" } })).toBe(true);
    expect(emailNeedsRetry({ notice: { id: "n", status: "pending", attempts: 0, error: "" } })).toBe(true);
    expect(emailNeedsRetry({ notice: { id: "n", status: "sent", attempts: 2, error: "" } })).toBe(false);
    expect(emailNeedsRetry({ notice: null })).toBe(false);
    expect(emailNeedsRetry({ notice: { id: "n", status: "failed", attempts: 1, error: APPROVAL_EMAIL_SUPPRESSED } })).toBe(false);
  });
});
