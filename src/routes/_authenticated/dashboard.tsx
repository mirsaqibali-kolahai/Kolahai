import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardList, FlaskConical, MapPin, Truck, UserRound, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { JarImage } from "@/components/jar-image";
import { ProductCard, QuantityStepper } from "@/components/product-card";
import { deliverySettingsQuery } from "@/lib/delivery-queries";
import { OrderCard } from "@/components/order-card";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { myOrdersQuery } from "@/lib/order-queries";
import { JAR_PRICE_PAISE, MAX_JARS, formatRupees } from "@/lib/pricing";
import { requireArea } from "@/lib/role-guard";
import { myProfileQuery } from "@/lib/profile-queries";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "My Kolahai Blu" },
      { name: "description", content: "Book water jars and follow your orders." },
      { property: "og:title", content: "My Kolahai Blu" },
      { property: "og:description", content: "Book water jars and follow your orders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: async ({ context }) => {
    await requireArea(context.queryClient, context.userId, "customer");
    const profile = await context.queryClient.fetchQuery(myProfileQuery(context.userId));
    if (profile.customer_type === "business") throw redirect({ to: "/business-account" });
  },
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(myOrdersQuery(context.userId)), context.queryClient.ensureQueryData(deliverySettingsQuery)]),
  component: DashboardPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const SHORTCUTS: { to: "/orders" | "/addresses" | "/profile" | "/water-quality"; label: string; icon: LucideIcon; tone: string }[] = [
  { to: "/orders", label: "My orders", icon: ClipboardList, tone: "bg-primary text-primary-foreground" },
  { to: "/addresses", label: "Addresses", icon: MapPin, tone: "bg-sun text-sun-foreground" },
  { to: "/profile", label: "My profile", icon: UserRound, tone: "bg-sky text-navy" },
  { to: "/water-quality", label: "Water quality", icon: FlaskConical, tone: "bg-success text-primary-foreground" },
];

function DashboardPage() {
  const { userId } = Route.useRouteContext();
  const { data: orders } = useSuspenseQuery(myOrdersQuery(userId));
  const { data: settings } = useSuspenseQuery(deliverySettingsQuery);
  const open = orders.filter((o) => o.status === "placed" || o.status === "out_for_delivery");
  // The admin sets the new jar price; without one, only refills are offered (same rule as the order screen).
  const newJarPrice = settings.new_jar_price_paise ?? 0;
  const [refills, setRefills] = useState(1);
  const [newJars, setNewJars] = useState(1);

  return (
    <div>
      <section className="bg-lake shadow-float relative isolate grid grid-cols-[minmax(0,1fr)_auto] items-end overflow-hidden rounded-[2rem] text-primary-foreground">
        <div aria-hidden="true" className="absolute -top-20 -left-16 -z-10 size-60 rounded-full bg-sky/40 blur-3xl" />
        <div aria-hidden="true" className="absolute -right-10 -bottom-24 -z-10 size-64 rounded-full bg-primary-foreground/20" />
        <div className="px-6 py-7 sm:px-10 sm:py-10">
          <h1 className="text-3xl font-extrabold sm:text-4xl">Need water?</h1>
          <p className="mt-2 font-medium opacity-95">
            {formatRupees(JAR_PRICE_PAISE)} per 20 L jar, delivered anywhere in Srinagar.
          </p>
          <Button asChild variant="sun" className="mt-5 h-12 rounded-full px-7 text-base shadow-float">
            <Link to="/order">
              Book a jar
              <ArrowRight className="size-5" />
            </Link>
          </Button>
        </div>
        <JarImage eager className="mr-4 h-40 w-auto sm:mr-12 sm:h-56" />
      </section>

      <nav aria-label="Shortcuts" className="mt-4 grid grid-cols-4 gap-2 sm:gap-3">
        {SHORTCUTS.map((item) => (
          <Link key={item.to} to={item.to} className="flex min-w-0 flex-col items-center gap-2 rounded-2xl bg-card px-1 py-3 text-center shadow-card transition-transform hover:-translate-y-0.5 sm:flex-row sm:px-4 sm:text-left">
            <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
              <item.icon className="size-5" aria-hidden="true" />
            </span>
            <span className="text-xs leading-tight font-bold sm:text-sm">{item.label}</span>
          </Link>
        ))}
      </nav>

      <section aria-labelledby="shop-heading" className="mt-8">
        <h2 id="shop-heading" className="text-xl font-extrabold sm:text-2xl">Order water</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ProductCard name="Water Refill" capacity="20 L" price={formatRupees(JAR_PRICE_PAISE)} priceNote="per jar" tag="Refill" note="Return one empty jar for every refill.">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <QuantityStepper value={refills} min={1} max={MAX_JARS} onChange={setRefills} fewer="Fewer refills" more="More refills" />
              <Button asChild className="h-11 rounded-full">
                <Link to="/order" search={{ kind: "refill", qty: refills }}>Order Now</Link>
              </Button>
            </div>
          </ProductCard>
          {newJarPrice > 0 ? (
            <ProductCard name="Water with New Jar" capacity="20 L" price={formatRupees(JAR_PRICE_PAISE + newJarPrice)} priceNote={`${formatRupees(JAR_PRICE_PAISE)} water + ${formatRupees(newJarPrice)} jar`} tag="New jar" tone="sun" note="No empty jar needed.">
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                <QuantityStepper value={newJars} min={1} max={MAX_JARS} onChange={setNewJars} fewer="Fewer new jars" more="More new jars" />
                <Button asChild className="h-11 rounded-full">
                  <Link to="/order" search={{ kind: "new", qty: newJars }}>Order Now</Link>
                </Button>
              </div>
            </ProductCard>
          ) : null}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-extrabold sm:text-2xl">Orders on the way ({open.length})</h2>
        {open.length === 0 ? (
          <div className="mt-3">
            <EmptyState icon={Truck} title="Nothing on the way right now." text="Your next delivery will show up here." />
          </div>
        ) : (
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            {open.map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
