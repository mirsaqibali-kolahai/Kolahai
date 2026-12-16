import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { CustomerProfileForm } from "@/components/customer-profile-form";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { requireArea } from "@/lib/role-guard";
import { myProfileQuery } from "@/lib/profile-queries";
const title = "My profile — Kolahai Blu";
const description = "Edit your residential or business customer details without changing your account or orders.";
export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({ meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  beforeLoad: ({ context }) => requireArea(context.queryClient, context.userId, "customer"),
  loader: ({ context }) => context.queryClient.ensureQueryData(myProfileQuery(context.userId)),
  component: Profile, errorComponent: RouteError, notFoundComponent: RouteNotFound,
});
function Profile() { const { userId } = Route.useRouteContext(); const { data } = useSuspenseQuery(myProfileQuery(userId)); return <><CustomerProfileForm profile={data} /><div className="mx-auto mt-4 max-w-2xl"><Link to="/reset-password" className="inline-flex h-10 items-center rounded-full bg-secondary px-4 text-sm font-semibold text-secondary-foreground transition-colors hover:bg-primary hover:text-primary-foreground">Change my password</Link></div></>; }
