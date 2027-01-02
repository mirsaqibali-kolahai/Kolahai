import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef } from "react";
import { Building2 } from "lucide-react";
import { requireArea } from "@/lib/role-guard";
import { myProfileQuery } from "@/lib/profile-queries";
import { completeBusinessRegistration } from "@/lib/profile.functions";
import { businessStatus } from "@/lib/business-registration";
import { businessPriceTiersQuery } from "@/lib/business-order-queries";
import { BUSINESS_MAX_JARS, formatRupees, tierRangeLabel } from "@/lib/pricing";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { PageBanner } from "@/components/page-banner";
import { Button } from "@/components/ui/button";

const title = "My business account — Kolahai Blu";
const description = "Your business account: approval status, business prices and ordering.";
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
  // Display only: the database shows business prices to approved businesses and refuses orders from anyone else.
  const approved = profile.customer_type === "business" && profile.business_approval_status === "approved";
  const { data: tiers = [] } = useQuery({ ...businessPriceTiersQuery(userId), enabled: approved });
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
  if (profile.customer_type !== "business") return <section className="rounded-3xl bg-card p-6 shadow-card"><h1 className="text-2xl font-bold">You have a residential account</h1><p className="my-4">This email is already used for a residential account, and one email holds one account type. To register a business, sign out and use a different email.</p><Button asChild><Link to="/dashboard">My dashboard</Link></Button><Button asChild variant="link"><Link to="/profile">My profile</Link></Button></section>;
  const status = businessStatus(profile.business_approval_status);
  return <div className="mx-auto max-w-2xl">
    <PageBanner icon={Building2} eyebrow="Kolahai Blu · Business" title={status.title} text={status.text} />
    {approved ? <section aria-labelledby="business-order-heading" className="mt-4 rounded-3xl bg-card p-6 shadow-card">
      <h2 id="business-order-heading" className="text-xl font-bold">Order water</h2>
      <p className="mt-1 text-sm text-muted-foreground">Up to {BUSINESS_MAX_JARS} jars per order, up to 30 days ahead. Pay on delivery or online.</p>
      {tiers.length > 0 ? <ul data-testid="business-prices" className="mt-4 grid grid-cols-3 gap-2">{tiers.map((t) => <li key={t.min_jars} className="rounded-2xl bg-secondary/60 px-2 py-2 text-center"><span className="block text-xs text-muted-foreground">{tierRangeLabel(t)}</span><span className="block font-display text-lg font-extrabold text-primary">{formatRupees(t.unit_price_paise)}</span><span className="block text-xs">per jar</span></li>)}</ul> : null}
      <Button asChild variant="sun" size="lg" className="mt-4 h-12 w-full rounded-full text-base"><Link to="/order">Order water</Link></Button>
    </section> : null}
    <section className="mt-4 space-y-4 rounded-3xl bg-card p-6 shadow-card">
      <h2 className="text-xl font-bold break-words">{profile.business_name}</h2>
      <p className="text-sm text-muted-foreground">Customer ID: {profile.customer_number}</p>
      <dl className="space-y-3 text-sm"><div><dt className="font-bold">Contact person</dt><dd>{profile.contact_name}</dd></div><div><dt className="font-bold">Email</dt><dd className="break-all">{profile.email}</dd></div><div><dt className="font-bold">Mobile number</dt><dd>{profile.phone}</dd></div><div><dt className="font-bold">Business address</dt><dd className="break-words">{profile.address}</dd></div></dl>
      {profile.business_approval_status === "rejected" && profile.business_approval_reason ? <p className="rounded-2xl bg-danger-soft p-4 text-sm">Rejection note: {profile.business_approval_reason}</p> : null}
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => void queryClient.invalidateQueries({ queryKey: ["profile", userId] })}>Refresh status</Button><Button asChild variant="secondary"><Link to="/profile">Edit business details</Link></Button><Button asChild variant="secondary"><Link to="/orders">My orders</Link></Button></div>
    </section>
  </div>;
}