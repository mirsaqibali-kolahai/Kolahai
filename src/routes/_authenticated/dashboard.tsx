import { Link, createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ClipboardList, MapPin } from "lucide-react";
import { OrderCard } from "@/components/order-card";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { myOrdersQuery } from "@/lib/order-queries";
import { JAR_PRICE_PAISE, formatRupees } from "@/lib/pricing";
import { requireArea } from "@/lib/role-guard";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "My Kolahai" },
      { name: "description", content: "Book water jars and follow your orders." },
      { property: "og:title", content: "My Kolahai" },
      { property: "og:description", content: "Book water jars and follow your orders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: ({ context }) => requireArea(context.queryClient, context.userId, "customer"),
  loader: ({ context }) => context.queryClient.ensureQueryData(myOrdersQuery(context.userId)),
  component: DashboardPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const linkCard =
  "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-border bg-card p-4 font-medium hover:border-primary";

function DashboardPage() {
  const { userId } = Route.useRouteContext();
  const { data: orders } = useSuspenseQuery(myOrdersQuery(userId));
  const open = orders.filter((o) => o.status === "placed" || o.status === "out_for_delivery");

  return (
    <div className="pt-2">
      <section className="bg-lake shadow-float rounded-3xl px-6 py-7 text-primary-foreground">
        <h1 className="text-3xl font-extrabold">Need water?</h1>
        <p className="mt-2 opacity-90">
          {formatRupees(JAR_PRICE_PAISE)} per 20 L jar, delivered anywhere in Srinagar.
        </p>
        <Button
          asChild
          size="lg"
          className="mt-5 h-12 rounded-full bg-card px-6 text-base font-semibold text-primary hover:bg-card/90"
        >
          <Link to="/order">Book a jar</Link>
        </Button>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Orders on the way ({open.length})</h2>
        {open.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing on the way right now.</p>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            {open.map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </div>
        )}
      </section>

      <div className="mt-8 grid grid-cols-2 gap-3">
        <Link to="/profile" className={linkCard}><MapPin className="size-5 text-primary" /><span>My profile</span></Link>
        <Link to="/water-quality" className={linkCard}><ClipboardList className="size-5 text-primary" /><span>Water quality</span></Link>
        <Link to="/orders" className={linkCard}>
          <ClipboardList className="size-5 text-primary" />
          <span className="truncate">My orders</span>
        </Link>
        <Link to="/addresses" className={linkCard}>
          <MapPin className="size-5 text-primary" />
          <span className="truncate">Addresses</span>
        </Link>
      </div>
    </div>
  );
}
