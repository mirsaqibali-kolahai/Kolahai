import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { CustomerProfileForm } from "@/components/customer-profile-form";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { requireArea } from "@/lib/role-guard";
import { myProfileQuery } from "@/lib/profile-queries";
import { supabase } from "@/integrations/supabase/client";
import { registrationDetails } from "@/lib/business-registration";
const title = "Welcome to Kolahai Blu";
const description = "Choose residential or business delivery and complete your customer details.";
export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({ meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  beforeLoad: async ({ context }) => {
    await requireArea(context.queryClient, context.userId, "customer", false);
    const profile = await context.queryClient.fetchQuery(myProfileQuery(context.userId));
    if (profile.customer_type) throw redirect({ to: "/dashboard" });
    const { data } = await supabase.auth.getUser();
    if (data.user && registrationDetails(data.user.user_metadata)) throw redirect({ to: "/business-account" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(myProfileQuery(context.userId)),
  component: Onboarding, errorComponent: RouteError, notFoundComponent: RouteNotFound,
});
function Onboarding() { const { userId } = Route.useRouteContext(); const { data } = useSuspenseQuery(myProfileQuery(userId)); return <CustomerProfileForm profile={data} onboarding />; }
