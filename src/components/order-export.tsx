import { useMutation, useQuery } from "@tanstack/react-query";
import { FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { deliveryAvailabilityQuery, deliverySettingsQuery } from "@/lib/delivery-queries";
import { addDays, formatDeliveryDate } from "@/lib/delivery-planner";
import { EXPORT_COLUMN_WIDTHS, EXPORT_HEADERS, downloadBlob, exportFileName, exportRow } from "@/lib/order-export";

const PAGE = 1000;

async function buildWorkbook(date: string): Promise<{ blob: Blob; count: number } | null> {
  const orders = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("orders")
      .select("order_number,customer_id,customer_name,phone,address,locality,pin_code,landmark,quantity,total_paise,status,delivery_date")
      .eq("delivery_date", date)
      .neq("status", "cancelled")
      .order("order_number")
      .range(from, from + PAGE - 1);
    if (error) throw new Error("Couldn't read the orders for that date. Please try again.");
    orders.push(...data);
    if (data.length < PAGE) break;
  }
  if (!orders.length) return null;
  const customerIds = [...new Set(orders.map((o) => o.customer_id))];
  const types = new Map<string, string | null>();
  for (let i = 0; i < customerIds.length; i += 200) {
    const { data, error } = await supabase.from("profiles").select("user_id,customer_type").in("user_id", customerIds.slice(i, i + 200));
    if (error) throw new Error("Couldn't read customer details. Please try again.");
    for (const p of data) types.set(p.user_id, p.customer_type);
  }
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const rows = [
    EXPORT_HEADERS.map((value) => ({ value, fontWeight: "bold" as const })),
    ...orders.map((o) => exportRow(o, types.get(o.customer_id) ?? null).map((value) => ({ value }))),
  ];
  const blob = await writeXlsxFile(rows, { sheet: "Orders", columns: EXPORT_COLUMN_WIDTHS.map((width) => ({ width })) }).toBlob();
  return { blob, count: orders.length };
}

export function OrderExport() {
  const { data: availability } = useQuery(deliveryAvailabilityQuery);
  const { data: settings } = useQuery(deliverySettingsQuery);
  // The first day still taking orders; every earlier day's list is final.
  const firstOpen = availability?.[0]?.date;
  const [picked, setPicked] = useState("");
  const date = picked || (firstOpen ? addDays(firstOpen, -1) : "");
  const stillOpen = Boolean(firstOpen && date && date >= firstOpen);
  const cutoff = settings?.cutoff_time.slice(0, 5) ?? "";
  const exportOrders = useMutation({
    mutationFn: () => buildWorkbook(date),
    onSuccess: (result) => {
      if (!result) { toast.error(`No orders to deliver on ${formatDeliveryDate(date)}.`); return; }
      downloadBlob(result.blob, exportFileName(date));
      toast.success(`${result.count} order${result.count === 1 ? "" : "s"} exported.`);
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="export-heading">
      <h2 id="export-heading" className="text-lg font-semibold">Daily order list</h2>
      <p className="mt-1 text-sm text-muted-foreground">Download every order for one delivery date as an Excel file. Cancelled orders are left out.</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="export-date">Delivery date</Label>
          <Input id="export-date" type="date" className="mt-1.5 h-11 w-44" value={date} onChange={(e) => setPicked(e.target.value)} />
        </div>
        <Button className="h-11" disabled={!date || exportOrders.isPending} onClick={() => exportOrders.mutate()}>
          <FileSpreadsheet />{exportOrders.isPending ? "Preparing file…" : "Export Today's Orders to Excel"}
        </Button>
      </div>
      {date ? (
        <p role="status" className={`mt-3 text-sm ${stillOpen ? "text-destructive" : "text-muted-foreground"}`}>
          {stillOpen
            ? `Orders for ${formatDeliveryDate(date)} can still be placed or cancelled until ${cutoff} on ${formatDeliveryDate(addDays(date, -1))}. This list is not final yet.`
            : `The cutoff for ${formatDeliveryDate(date)} has passed. This list is final.`}
        </p>
      ) : null}
    </section>
  );
}
