// @vitest-environment-options {"url":"https://kolahai.com/orders"}
import { beforeEach, describe, expect, it } from "vitest";
import { canTrackMetaEvent, canTrackMetaPage, META_PIXEL_ID, metaPurchaseEventId, trackMetaPurchase } from "@/lib/meta-events";
import { saveChoices } from "@/lib/consent";

describe("Meta pixel privacy boundaries", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    delete window.fbq;
    delete window._fbq;
    document.querySelectorAll("script[data-meta-pixel]").forEach((script) => script.remove());
    window.history.replaceState({}, "", "/orders");
  });

  it("uses the owner's pixel on public production pages", () => {
    expect(META_PIXEL_ID).toBe("1912894723168057");
    expect(canTrackMetaPage("kolahai.com", "/", "", "")).toBe(true);
  });
  it("never tracks preview visits", () => {
    expect(canTrackMetaPage("localhost", "/", "", "")).toBe(false);
    expect(canTrackMetaPage("id-preview.lovable.app", "/", "", "")).toBe(false);
  });
  it("excludes checkout, accounts, authentication and staff page views", () => {
    for (const path of ["/order", "/owner", "/deliveries", "/dashboard", "/auth", "/orders", "/profile", "/admin-login", "/driver-login"]) {
      expect(canTrackMetaPage("kolahai.com", path, "", "")).toBe(false);
    }
  });
  it("allows Meta campaign tags but excludes private parameters and fragments", () => {
    expect(canTrackMetaPage("kolahai.com", "/", "?utm_source=facebook&utm_medium=paid_social&utm_campaign=launch&fbclid=test", "")).toBe(true);
    expect(canTrackMetaPage("kolahai.com", "/", "?email=private", "")).toBe(false);
    expect(canTrackMetaPage("kolahai.com", "/", "", "#access_token=private")).toBe(false);
  });
  it("allows conversion events only on checkout and customer payment recovery", () => {
    expect(canTrackMetaEvent("kolahai.com", "/order", "?kind=new&qty=2", "")).toBe(true);
    expect(canTrackMetaEvent("kolahai.com", "/orders", "", "")).toBe(true);
    expect(canTrackMetaEvent("kolahai.com", "/owner", "", "")).toBe(false);
    expect(canTrackMetaEvent("kolahai.com", "/order", "?phone=private", "")).toBe(false);
  });
  it("keeps one stable purchase reference for deduplication", () => {
    expect(metaPurchaseEventId("order-123")).toBe("purchase-order-123");
  });
  it("sends a verified purchase value without customer or order identifiers", async () => {
    saveChoices({ advertising: "granted" });
    expect(await trackMetaPurchase({ orderId: "private-order-id", value: 349, currency: "INR", paidAt: "2026-12-27T12:00:00Z" })).toBe(true);
    const purchase = window.fbq?.queue.find((args) => args[0] === "track" && args[1] === "Purchase");
    expect(purchase).toEqual(["track", "Purchase", { value: 349, currency: "INR" }, { eventID: "purchase-private-order-id" }]);
    expect(JSON.stringify(purchase)).not.toContain("paidAt");
    expect(await trackMetaPurchase({ orderId: "private-order-id", value: 349, currency: "INR", paidAt: "2026-12-27T12:00:00Z" })).toBe(false);
    expect(window.fbq?.queue.filter((args) => args[0] === "track" && args[1] === "Purchase")).toHaveLength(1);
  });
  it("does not initialize Meta after advertising consent is declined", async () => {
    saveChoices({ advertising: "denied" });
    expect(await trackMetaPurchase({ orderId: "order-123", value: 99, currency: "INR", paidAt: "2026-12-27T12:00:00Z" })).toBe(false);
    expect(window.fbq).toBeUndefined();
  });
});
