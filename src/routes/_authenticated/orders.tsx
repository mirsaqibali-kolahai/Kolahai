import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ClipboardList, CreditCard, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useOnlinePayment } from "@/hooks/use-online-payment";
import { canPayOnline } from "@/lib/payments";
import { confirmOnlinePayment, refundCancelledOrder } from "@/lib/payments.functions";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { OrderCard } from "@/components/order-card";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { requireArea } from "@/lib/role-guard";
import { CANCELLATION_CLOSED_MESSAGE, cancellableOrderIdsQuery, myOrdersQuery } from "@/lib/order-queries";
import { trackMetaPurchase } from "@/lib/meta-events";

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

  const payOnline = useOnlinePayment();
  const checkPayment = useServerFn(confirmOnlinePayment);
  const sendRefund = useServerFn(refundCancelledOrder);

  // A customer who paid in their UPI app may never have returned to the payment screen: ask Razorpay once on opening.
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const waiting = orders.filter((o) => o.razorpay_order_id && canPayOnline(o));
    if (waiting.length === 0) return;
    void Promise.all(waiting.map((o) => checkPayment({ data: { orderId: o.id } }).catch(() => ({ paid: false, confirmation: undefined })))).then((results) => {
      for (const result of results) if (result.confirmation) void trackMetaPurchase(result.confirmation);
      if (results.some((r) => r.paid)) void queryClient.invalidateQueries({ queryKey: ["orders"] });
    });
  }, [orders, checkPayment, queryClient]);

  const pay = useMutation({
    mutationFn: (id: string) => payOnline(id),
    onSuccess: async (outcome) => {
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      if (outcome.paid) toast.success("Payment received. Thank you!");
      else toast.error(outcome.error ?? "The payment was not completed. You can try again or pay the driver at your door.");
    },
  });

  const cancel = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc("cancel_order", { _id: id });
      if (error) throw new Error(error.message);
      // A cancelled order that was paid online gets its money back straight away.
      const paid = orders.find((o) => o.id === id)?.payment_status === "paid";
      const refunded = data && paid ? (await sendRefund({ data: { orderId: id } }).catch(() => ({ refunded: false }))).refunded : false;
      return { done: data, paid, refunded };
    },
    onSuccess: async ({ done, paid, refunded }) => {
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      if (!done) toast.error("A driver has already taken this order.");
      else if (!paid) toast.success("Order cancelled.");
      else if (refunded) toast.success("Order cancelled. Your payment is being refunded to the method you paid with.");
      else toast.warning("Order cancelled. Your refund is being arranged — Kolahai Blu will send it shortly.", { duration: 10_000 });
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
              {o.payment_method === "online" && canPayOnline(o) ? (
                <Button size="sm" className="h-9 rounded-full px-4" disabled={pay.isPending} onClick={() => pay.mutate(o.id)}>
                  <CreditCard />
                  {pay.isPending && pay.variables === o.id ? "Opening payment…" : "Pay online now"}
                </Button>
              ) : null}
              {o.payment_status === "refund_due" ? <p className="w-full rounded-2xl bg-sun-soft px-3.5 py-2.5 text-xs font-medium">Your payment for this cancelled order is being refunded.</p> : null}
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
