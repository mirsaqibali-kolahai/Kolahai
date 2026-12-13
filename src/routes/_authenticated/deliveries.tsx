import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Check, Navigation, Phone, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { OrderCard } from "@/components/order-card";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { requireArea } from "@/lib/role-guard";
import { supabase } from "@/integrations/supabase/client";
import { getCurrentPosition } from "@/lib/geo";
import { deliveryOrdersQuery } from "@/lib/order-queries";
import { formatRupees } from "@/lib/pricing";
import {
  MAX_STOPS_PER_LINK,
  planRoute,
  routeNavigationUrl,
  stopNavigationUrl,
  type Point,
} from "@/lib/route";

export const Route = createFileRoute("/_authenticated/deliveries")({
  head: () => ({
    meta: [
      { title: "Deliveries — Kolahai" },
      { name: "description", content: "Driver route for water jar deliveries in Srinagar." },
      { property: "og:title", content: "Deliveries — Kolahai" },
      { property: "og:description", content: "Driver route for water jar deliveries in Srinagar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: ({ context }) => requireArea(context.queryClient, context.userId, "driver"),
  loader: ({ context }) => context.queryClient.ensureQueryData(deliveryOrdersQuery(context.userId)),
  component: DeliveriesPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

// Lal Chowk, used to order the route until the driver shares a location.
const CITY_CENTRE: Point = { lat: 34.0722, lng: 74.8096 };

function DeliveriesPage() {
  const { userId } = Route.useRouteContext();
  const { data: orders, refetch, isFetching } = useSuspenseQuery(deliveryOrdersQuery(userId));
  const queryClient = useQueryClient();
  const [here, setHere] = useState<Point | null>(null);

  useEffect(() => {
    getCurrentPosition()
      .then(setHere)
      .catch(() => setHere(null));
  }, []);

  const route = useMemo(
    () =>
      planRoute(
        here ?? CITY_CENTRE,
        orders.filter((o) => o.status === "out_for_delivery"),
      ),
    [orders, here],
  );
  const routeUrl = routeNavigationUrl(route);
  const toCollect = route.reduce((sum, o) => sum + o.total_paise, 0);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["orders"] });

  const deliver = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc("mark_delivered", { _id: id });
      if (error) throw error;
      return data;
    },
    onSuccess: async (done) => {
      await refresh();
      if (done) toast.success("Marked as delivered.");
      else toast.error("This order is no longer assigned to you.");
    },
    onError: () => toast.error("Couldn't update the order. Please try again."),
  });

  return (
    <div className="pt-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h1 className="truncate text-3xl font-bold">Deliveries</h1>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw />
          Refresh
        </Button>
      </div>

      <section className="mt-5">
        <h2 className="text-lg font-semibold">My route ({route.length})</h2>
        {route.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No deliveries assigned to you yet.
          </p>
        ) : (
          <>
            <div className="bg-lake shadow-float mt-3 rounded-2xl p-4 text-primary-foreground">
              <p className="text-sm opacity-85">
                {here
                  ? "Stops are ordered nearest first from where you are."
                  : "Turn on location to order stops from where you are."}
              </p>
              <p className="mt-1 font-display text-xl font-bold">
                Collect {formatRupees(toCollect)} in total
              </p>
              {routeUrl ? (
                <Button
                  asChild
                  className="mt-3 h-11 w-full rounded-full bg-accent text-accent-foreground hover:bg-accent/90"
                >
                  <a href={routeUrl} target="_blank" rel="noreferrer">
                    <Navigation />
                    Start route in Google Maps
                  </a>
                </Button>
              ) : null}
              {route.length > MAX_STOPS_PER_LINK ? (
                <p className="mt-2 text-xs opacity-85">
                  Google Maps opens the first {MAX_STOPS_PER_LINK} stops. Deliver those, then start
                  the route again.
                </p>
              ) : null}
            </div>
            <div className="mt-3 flex flex-col gap-3">
              {route.map((o, i) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  showCustomer
                  lead={
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm font-bold text-primary-foreground">
                      {i + 1}
                    </span>
                  }
                >
                  <Button asChild size="sm" variant="secondary">
                    <a href={stopNavigationUrl(o)} target="_blank" rel="noreferrer">
                      <Navigation />
                      Navigate
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <a href={`tel:+91${o.phone}`}>
                      <Phone />
                      Call
                    </a>
                  </Button>
                  <Button size="sm" disabled={deliver.isPending} onClick={() => deliver.mutate(o.id)}>
                    <Check />
                    Delivered &amp; paid
                  </Button>
                </OrderCard>
              ))}
            </div>
          </>
        )}
      </section>

    </div>
  );
}
