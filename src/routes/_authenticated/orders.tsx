import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { OrderCard } from "@/components/order-card";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { requireArea } from "@/lib/role-guard";
import { myOrdersQuery } from "@/lib/order-queries";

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
  loader: ({ context }) => context.queryClient.ensureQueryData(myOrdersQuery(context.userId)),
  component: OrdersPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function OrdersPage() {
  const { userId } = Route.useRouteContext();
  const { data: orders } = useSuspenseQuery(myOrdersQuery(userId));
  const queryClient = useQueryClient();

  const cancel = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc("cancel_order", { _id: id });
      if (error) throw error;
      return data;
    },
    onSuccess: async (done) => {
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      if (done) toast.success("Order cancelled.");
      else toast.error("A driver has already taken this order.");
    },
    onError: () => toast.error("Couldn't cancel. Please try again."),
  });

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-bold">My orders</h1>
      {orders.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-border p-8 text-center">
          <p className="text-muted-foreground">You haven't ordered yet.</p>
          <Button asChild className="mt-4 rounded-full">
            <Link to="/order">Book a jar</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-3">
          {orders.map((o) => (
            <OrderCard key={o.id} order={o}>
              {o.status === "placed" ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={cancel.isPending}
                  onClick={() => cancel.mutate(o.id)}
                >
                  Cancel order
                </Button>
              ) : null}
            </OrderCard>
          ))}
        </div>
      )}
    </div>
  );
}
