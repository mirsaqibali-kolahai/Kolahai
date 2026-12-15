import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { Tables } from "@/integrations/supabase/types";
import { formatRupees } from "@/lib/pricing";
import { formatDeliveryDate } from "@/lib/delivery-planner";
import { formatFullAddress } from "@/lib/address-schema";

export type Order = Tables<"orders">;

const STATUS: Record<string, { label: string; className: string }> = {
  placed: { label: "Scheduled", className: "bg-secondary text-secondary-foreground" },
  out_for_delivery: { label: "On the way", className: "bg-accent text-accent-foreground" },
  delivered: { label: "Delivered", className: "bg-success text-primary-foreground" },
  cancelled: { label: "Cancelled", className: "bg-muted text-muted-foreground" },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, className: "bg-muted text-muted-foreground" };
  return <Badge className={`border-transparent ${s.className}`}>{s.label}</Badge>;
}

export function OrderCard({
  order,
  showCustomer = false,
  lead,
  children,
}: {
  order: Order;
  showCustomer?: boolean;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-border bg-card p-4 shadow-xs">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {lead}
          <div className="min-w-0">
            <p className="text-sm font-bold text-primary">{order.order_number}</p>
            <p className="truncate font-display text-lg font-semibold">
              {showCustomer ? order.customer_name : `${order.quantity} × 20 L jar`}
            </p>
            <p className="text-sm text-muted-foreground">
              {showCustomer ? `${order.quantity} jar${order.quantity > 1 ? "s" : ""} · ` : ""}
              {new Date(order.created_at).toLocaleString("en-IN", {
                day: "numeric",
                month: "short",
                hour: "numeric",
                minute: "2-digit",
                timeZone: "Asia/Kolkata",
              })}
            </p>
          </div>
        </div>
        <StatusBadge status={order.status} />
      </div>
      <p className="mt-3 text-sm">
        {formatFullAddress(order)}
        {order.landmark ? <span className="text-muted-foreground"> · near {order.landmark}</span> : null}
      </p>
      {order.delivery_date ? <p className="mt-2 text-sm font-medium text-primary">Delivery: {formatDeliveryDate(order.delivery_date)}</p> : null}
      <p className="mt-2 text-sm font-medium">
        {order.status === "delivered" ? "Paid to driver: " : "Pay the driver: "}
        <span className="font-display text-base font-bold">{formatRupees(order.total_paise)}</span>
      </p>
      {children ? <div className="mt-4 flex flex-wrap gap-2">{children}</div> : null}
    </article>
  );
}
