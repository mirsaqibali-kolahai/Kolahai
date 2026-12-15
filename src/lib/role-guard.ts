import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { authQueryOptions } from "@/hooks/use-auth";
import { myProfileQuery } from "./profile-queries";
import { redirectFor, type Role } from "./roles";

/**
 * Page-level guard for routes under _authenticated: sends the user to their own dashboard when
 * the page belongs to another role. The database enforces the same rules on the data itself.
 */
export async function requireArea(queryClient: QueryClient, userId: string, area: Role, requireOnboarding = true) {
  const auth = await queryClient.fetchQuery({ ...authQueryOptions, staleTime: 0 });
  if (auth.user?.id !== userId) throw redirect({ to: "/auth" });
  const to = redirectFor(auth.roles, area);
  if (to) throw redirect({ to });
  if (area === "customer" && requireOnboarding) {
    const profile = await queryClient.fetchQuery({ ...myProfileQuery(userId), staleTime: 0 });
    if (!profile.customer_type) throw redirect({ to: "/onboarding" });
  }
}
