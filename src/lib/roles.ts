// Each account has exactly one area of the app: admin beats driver, everyone else is a customer.
export type Role = "admin" | "driver" | "customer";

export const ROLE_HOME = {
  admin: "/owner",
  driver: "/deliveries",
  customer: "/dashboard",
} as const;

export function primaryRole(roles: readonly string[]): Role {
  if (roles.includes("admin")) return "admin";
  if (roles.includes("driver")) return "driver";
  return "customer";
}

/** Where to send someone who opens a page of `area`; null when the page is theirs. */
export function redirectFor(roles: readonly string[], area: Role) {
  const role = primaryRole(roles);
  return role === area ? null : ROLE_HOME[role];
}
