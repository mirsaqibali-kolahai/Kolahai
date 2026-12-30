import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function consentFor(country: string) {
  vi.resetModules();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(`h=${location.hostname}\nloc=${country}\n`)));
  return import("@/lib/consent");
}

describe("where the cookie popup is shown", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it("stays hidden in India and measures in the background", async () => {
    const consent = await consentFor("IN");
    expect(await consent.needsAnswer(["analytics", "advertising"])).toBe(false);
    expect(await consent.canTrack("advertising")).toBe(true);
  });

  it("still honours a visitor in India who switched advertising off", async () => {
    const consent = await consentFor("IN");
    consent.saveChoices({ advertising: "denied" });
    expect(await consent.canTrack("advertising")).toBe(false);
  });

  it.each(["DE", "GB", "CH"])("asks first in %s and measures nothing until answered", async (country) => {
    const consent = await consentFor(country);
    expect(await consent.needsAnswer(["analytics", "advertising"])).toBe(true);
    expect(await consent.canTrack("advertising")).toBe(false);
  });

  it("asks first when the visitor's country cannot be found", async () => {
    const consent = await consentFor("XX");
    expect(await consent.needsAnswer(["analytics", "advertising"])).toBe(true);
    expect(await consent.canTrack("advertising")).toBe(false);
  });
});
