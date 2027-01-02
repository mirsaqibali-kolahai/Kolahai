import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef } from "react";
import { Building2 } from "lucide-react";
import { requireArea } from "@/lib/role-guard";
import { myProfileQuery } from "@/lib/profile-queries";
import { completeBusinessRegistration } from "@/lib/profile.functions";
import { businessStatus } from "@/lib/business-registration";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { PageBanner } from "@/components/page-banner";
import { Button } from "@/components/ui/button";

const title = "My business account — Kolahai Blu";
const description = "View your own business registration and approval status.";
export const Route = createFileRoute("/_authenticated/business-account")({
  head: () => ({ meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  beforeLoad: ({ context }) => requireArea(context.queryClient, context.userId, "customer", false),
  loader: ({ context }) => context.queryClient.ensureQueryData(myProfileQuery(context.userId)),
  component: BusinessAccount, errorComponent: RouteError, notFoundComponent: RouteNotFound,
});

function BusinessAccount() {
  const { userId } = Route.useRouteContext();
  const { data: profile } = useSuspenseQuery(myProfileQuery(userId));
  const queryClient = useQueryClient();
  const complete = useServerFn(completeBusinessRegistration);
  const started = useRef(false);
  const mutation = useMutation({ mutationFn: () => complete(), onSuccess: async (result) => {
    if (result.ok) await queryClient.invalidateQueries({ queryKey: ["profile", userId] });
  } });
  useEffect(() => {
    if (!profile.customer_type && !started.current) { started.current = true; mutation.mutate(); }
  }, [profile.customer_type, mutation]);
  if (!profile.customer_type) return <section className="rounded-3xl bg-card p-6 shadow-card">
    <h1 className="text-2xl font-bold">Completing business registration</h1>
    {mutation.isPending ? <p role="status" className="mt-3">Saving your verified business details…</p> : null}
    {mutation.isError || (mutation.data && !mutation.data.ok) ? <><p role="alert" className="my-4 text-destructive">{mutation.data && !mutation.data.ok ? mutation.data.error : "Couldn't connect. Please try again."}</p><Button onClick={() => mutation.mutate()}>Retry registration</Button><Button asChild variant="link"><Link to="/profile">Complete my profile</Link></Button></> : null}
  </section>;
  if (profile.customer_type !== "business") return <section className="rounded-3xl bg-card p-6 shadow-card"><h1 className="text-2xl font-bold">You have a residential account</h1><p className="my-4">Your existing account has not been changed. You can update your customer type in My profile.</p><Button asChild><Link to="/dashboard">My dashboard</Link></Button><Button asChild variant="link"><Link to="/profile">My profile</Link></Button></section>;
  const status = businessStatus(profile.business_approval_status);
  return <div className="mx-auto max-w-2xl">
    <PageBanner icon={Building2} eyebrow="Kolahai Blu · Business" title={status.title} text={status.text} />
    <section className="mt-4 space-y-4 rounded-3xl bg-card p-6 shadow-card">
      <h2 className="text-xl font-bold break-words">{profile.business_name}</h2>
      <p className="text-sm text-muted-foreground">Customer ID: {profile.customer_number}</p>
      <dl className="space-y-3 text-sm"><div><dt className="font-bold">Contact person</dt><dd>{profile.contact_name}</dd></div><div><dt className="font-bold">Email</dt><dd className="break-all">{profile.email}</dd></div><div><dt className="font-bold">Mobile number</dt><dd>{profile.phone}</dd></div><div><dt className="font-bold">Business address</dt><dd className="break-words">{profile.address}</dd></div></dl>
      {profile.business_approval_status === "rejected" && profile.business_approval_reason ? <p className="rounded-2xl bg-danger-soft p-4 text-sm">Rejection note: {profile.business_approval_reason}</p> : null}
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => void queryClient.invalidateQueries({ queryKey: ["profile", userId] })}>Refresh status</Button><Button asChild variant="secondary"><Link to="/profile">Edit business details</Link></Button><Button asChild variant="secondary"><Link to="/orders">My orders</Link></Button></div>
    </section>
  </div>;
}