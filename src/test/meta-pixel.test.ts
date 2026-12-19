import { describe, expect, it } from "vitest";
import { canTrackMetaPage, META_PIXEL_ID } from "@/components/meta-pixel";

describe("Meta pixel privacy boundaries", () => {
  it("uses the owner's pixel on public production pages", () => {
    expect(META_PIXEL_ID).toBe("1912894723168057");
    expect(canTrackMetaPage("kolahai.com", "/", "", "")).toBe(true);
  });
  it("never tracks preview visits", () => {
    expect(canTrackMetaPage("localhost", "/", "", "")).toBe(false);
    expect(canTrackMetaPage("id-preview.lovable.app", "/", "", "")).toBe(false);
  });
  it("excludes checkout, accounts, authentication and staff pages", () => {
    for (const path of ["/order", "/owner", "/deliveries", "/dashboard", "/auth", "/orders", "/profile", "/admin-login", "/driver-login"]) {
      expect(canTrackMetaPage("kolahai.com", path, "", "")).toBe(false);
    }
  });
  it("excludes query parameters and fragments", () => {
    expect(canTrackMetaPage("kolahai.com", "/", "?email=private", "")).toBe(false);
    expect(canTrackMetaPage("kolahai.com", "/", "", "#access_token=private")).toBe(false);
  });
});