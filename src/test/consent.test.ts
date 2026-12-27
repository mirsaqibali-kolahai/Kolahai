import { beforeEach, describe, expect, it } from "vitest";
import { readChoice, saveChoices } from "@/lib/consent";

describe("remembered cookie choices", () => {
  beforeEach(() => localStorage.clear());

  it("remembers analytics and advertising independently", () => {
    saveChoices({ analytics: "granted", advertising: "denied" });
    expect(readChoice("analytics")).toBe("granted");
    expect(readChoice("advertising")).toBe("denied");
  });

  it("lets a visitor withdraw advertising without changing analytics", () => {
    saveChoices({ analytics: "granted", advertising: "granted" });
    saveChoices({ advertising: "denied" });
    expect(readChoice("analytics")).toBe("granted");
    expect(readChoice("advertising")).toBe("denied");
  });
});
