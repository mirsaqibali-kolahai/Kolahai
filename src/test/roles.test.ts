import { describe, expect, it } from "vitest";
import { primaryRole, redirectFor, ROLE_HOME } from "@/lib/roles";

describe("separate dashboard permissions", () => {
  it("sends admins only to /owner", () => {
    expect(ROLE_HOME[primaryRole(["admin", "driver"])]).toBe("/owner");
    expect(redirectFor(["admin"], "driver")).toBe("/owner");
    expect(redirectFor(["admin"], "customer")).toBe("/owner");
    expect(redirectFor(["admin"], "admin")).toBeNull();
  });
  it("sends approved drivers to /deliveries and blocks admin/customer pages", () => {
    expect(ROLE_HOME[primaryRole(["driver"])]).toBe("/deliveries");
    expect(redirectFor(["driver"], "admin")).toBe("/deliveries");
    expect(redirectFor(["driver"], "customer")).toBe("/deliveries");
    expect(redirectFor(["driver"], "driver")).toBeNull();
  });
  it("sends customers to /dashboard without granting staff roles", () => {
    expect(ROLE_HOME[primaryRole([])]).toBe("/dashboard");
    expect(redirectFor([], "admin")).toBe("/dashboard");
    expect(redirectFor([], "driver")).toBe("/dashboard");
    expect(redirectFor([], "customer")).toBeNull();
  });
});
