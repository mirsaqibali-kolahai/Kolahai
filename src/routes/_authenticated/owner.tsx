import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { OrderCard } from "@/components/order-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { allOrdersQuery, driverEmailsQuery } from "@/lib/order-queries";
import { formatRupees } from "@/lib/pricing";

export const Route = createFileRoute("/_authenticated/owner")({
  head: () => ({
    meta: [
      { title: "Owner — Jhelum Jal" },
      { name: "description", content: "Manage drivers and see every order." },
      { property: "og:title", content: "Owner — Jhelum Jal" },
      { property: "og:description", content: "Manage drivers and see every order." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OwnerPage,
});

function OwnerPage() {
  const { isLoading, isOwner } = useAuth();
  if (isLoading) return null;
  if (!isOwner) {
    return (
      <div className="pt-10 text-center">
        <h1 className="text-2xl font-bold">Owner only</h1>
        <p className="mt-2 text-muted-foreground">This page is for the business owner.</p>
      </div>
    );
  }
  return <OwnerDashboard />;
}

function OwnerDashboard() {
  const queryClient = useQueryClient();
  const orders = useQuery(allOrdersQuery);
  const drivers = useQuery(driverEmailsQuery);
  const [email, setEmail] = useState("");

  const add = useMutation({
    mutationFn: async (value: string) => {
      const { error } = await supabase.rpc("add_driver", { _email: value });
      if (error) throw error;
    },
    onSuccess: async () => {
      setEmail("");
      await queryClient.invalidateQueries({ queryKey: ["driver-emails"] });
      toast.success("Driver added.");
    },
    onError: (e) => toast.error(e.message.includes("valid email") ? "Enter a valid email address." : "Couldn't add the driver."),
  });

  const remove = useMutation({
    mutationFn: async (value: string) => {
      const { error } = await supabase.rpc("remove_driver", { _email: value });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["driver-emails"] });
      toast.success("Driver removed.");
    },
    onError: () => toast.error("Couldn't remove the driver."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (email.trim()) add.mutate(email.trim());
  }

  const list = orders.data ?? [];
  const count = (status: string) => list.filter((o) => o.status === status).length;
  const collected = list
    .filter((o) => o.status === "delivered")
    .reduce((sum, o) => sum + o.total_paise, 0);
  const stats = [
    { label: "Waiting", value: String(count("placed")) },
    { label: "On the way", value: String(count("out_for_delivery")) },
    { label: "Delivered", value: String(count("delivered")) },
    { label: "Collected", value: formatRupees(collected) },
  ];

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-bold">Owner</h1>
      <p className="mt-1 text-sm text-muted-foreground">From your latest 100 orders.</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">{s.label}</p>
            <p className="font-display text-2xl font-bold">{s.value}</p>
          </div>
        ))}
      </div>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Drivers</h2>
        <p className="text-sm text-muted-foreground">
          Add the email a driver signs in with. Only these people see deliveries.
        </p>
        <form onSubmit={submit} className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <div className="min-w-0">
            <Label htmlFor="driver-email">Driver's email</Label>
            <Input
              id="driver-email"
              type="email"
              className="mt-1.5 h-11"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="driver@gmail.com"
            />
          </div>
          <Button type="submit" className="h-11" disabled={add.isPending}>
            Add driver
          </Button>
        </form>
        <ul className="mt-3 flex flex-col gap-2">
          {(drivers.data ?? []).map((d) => (
            <li
              key={d}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border bg-card px-4 py-2"
            >
              <span className="truncate text-sm">{d}</span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${d}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(d)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
          {drivers.data?.length === 0 ? (
            <li className="text-sm text-muted-foreground">
              No drivers yet. Until you add one, you can deliver orders yourself from Deliveries.
            </li>
          ) : null}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">All orders</h2>
        {orders.isPending ? (
          <p className="mt-2 text-sm text-muted-foreground">Loading orders…</p>
        ) : list.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No orders yet.</p>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            {list.map((o) => (
              <OrderCard key={o.id} order={o} showCustomer />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
