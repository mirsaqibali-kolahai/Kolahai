import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ClipboardList, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { OrderCard } from "@/components/order-card";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { requireArea } from "@/lib/role-guard";
import { CANCELLATION_CLOSED_MESSAGE, cancellableOrderIdsQuery, myOrdersQuery } from "@/lib/order-queries";

export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({
    meta: [
      { title: "My orders — Kolahai" },
      { name: "description", content: "Track your water jar orders." },
      { property: "og:title", content: "My orders — Kolahai" },
      { property: "og:description", content: "Track your water jar orders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: ({ context }) => requireArea(context.queryClient, context.userId, "customer"),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(myOrdersQuery(context.userId)), context.queryClient.ensureQueryData(cancellableOrderIdsQuery(context.userId))]),
  component: OrdersPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function OrdersPage() {
  const { userId } = Route.useRouteContext();
  const { data: orders } = useSuspenseQuery(myOrdersQuery(userId));
  // Rechecked every minute against server time so the option disappears once the cutoff passes.
  const { data: cancellable } = useSuspenseQuery({ ...cancellableOrderIdsQuery(userId), refetchInterval: 60_000 });
  const queryClient = useQueryClient();

  const cancel = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc("cancel_order", { _id: id });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: async (done) => {
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      if (done) toast.success("Order cancelled.");
      else toast.error("A driver has already taken this order.");
    },
    onError: async (e) => {
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      toast.error(e.message.includes("cutoff time has passed") ? CANCELLATION_CLOSED_MESSAGE : "Couldn't cancel. Please try again.");
    },
  });

  return (
    <div>
      <h1 className="text-3xl font-extrabold">My orders</h1>
      {orders.length === 0 ? (
        <div className="mt-5">
          <EmptyState icon={ClipboardList} title="You haven't ordered yet." text="Your water orders will appear here.">
            <Button asChild className="h-11 rounded-full px-6">
              <Link to="/order">Book a jar</Link>
            </Button>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-5 grid items-start gap-4 lg:grid-cols-2">
          {orders.map((o) => (
            <OrderCard key={o.id} order={o}>
              {o.status !== "placed" ? null : cancellable.includes(o.id) ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-full border-destructive/30 px-4 text-destructive hover:bg-danger-soft hover:text-destructive"
                  disabled={cancel.isPending}
                  onClick={() => cancel.mutate(o.id)}
                >
                  <X />
                  Cancel order
                </Button>
              ) : (
                <p className="rounded-2xl bg-muted px-3.5 py-2.5 text-xs text-muted-foreground">{CANCELLATION_CLOSED_MESSAGE}</p>
              )}
            </OrderCard>
          ))}
        </div>
      )}
    </div>
  );
}
