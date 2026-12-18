import { describe, expect, it } from "vitest";
import { parseCheckoutDraft } from "@/lib/checkout-draft";
import { initialCheckoutAddress } from "@/lib/address-queries";
const now = 1_000_000;
const draft = { savedAt: now, choice: "new", refillQty: 1, newQty: 2, extraRefills: 1, name: "Saqib", phone: "9622953994", landmark: "Blue gate", payment: "online", chosenDate: "2026-12-19", place: { address: "Residency Road, Srinagar", locality: "Lal Chowk", city: "Srinagar", pinCode: "190001", formattedAddress: "Residency Road, Srinagar 190001", placeId: "test-place", components: [], lat: 34.07, lng: 74.84 } };
describe("guest checkout draft", () => {
  it("keeps quantities, exact pin, date and payment through sign-in", () => {
    expect(parseCheckoutDraft(JSON.stringify(draft), now)).toEqual(draft);
  });
  it("discards expired, future and invalid drafts", () => {
    expect(parseCheckoutDraft(JSON.stringify(draft), now + 30 * 60_000 + 1)).toBeNull();
    expect(parseCheckoutDraft(JSON.stringify(draft), now - 1)).toBeNull();
    expect(parseCheckoutDraft("invalid", now)).toBeNull();
    expect(parseCheckoutDraft(JSON.stringify({ ...draft, newQty: 500 }), now)).toBeNull();
  });
});
describe("saved checkout address", () => {
  const sole = { is_default: false, id: "sole" };
  const defaultAddress = { is_default: true, id: "default" };
  it("uses the sole saved address without a default", () => expect(initialCheckoutAddress([sole])).toEqual(sole));
  it("prefers the flagged default without silently choosing a secondary address", () => {
    expect(initialCheckoutAddress([sole, defaultAddress])).toEqual(defaultAddress);
    expect(initialCheckoutAddress([sole, { ...sole, id: "other" }])).toBeNull();
    expect(initialCheckoutAddress([])).toBeNull();
  });
});
