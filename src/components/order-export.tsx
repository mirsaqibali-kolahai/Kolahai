import { useMutation } from "@tanstack/react-query";
import { FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { EXPORT_COLUMN_WIDTHS, EXPORT_HEADERS, downloadBlob, exportFileName, exportOrder, exportRow } from "@/lib/order-export";

const PAGE = 1000;

async function buildWorkbook(date: string | null): Promise<{ blob: Blob; count: number } | null> {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const base = supabase
      .from("orders")
      .select("order_number,customer_id,customer_name,phone,address,locality,pin_code,landmark,quantity,new_jar_quantity,new_jar_unit_price_paise,total_paise,status,delivery_date,payment_status");
    const scoped = date === null ? base.is("delivery_date", null) : base.eq("delivery_date", date);
    const { data, error } = await scoped.order("order_number").range(from, from + PAGE - 1);
    if (error) throw new Error("Couldn't read the orders for this delivery cycle. Please try again.");
    all.push(...data);
    if (data.length < PAGE) break;
  }
  if (!all.length) return null;
  const orders = exportOrder(all);
  const customerIds = [...new Set(orders.map((o) => o.customer_id))];
  const customers = new Map<string, { type: string | null; number: string }>();
  for (let i = 0; i < customerIds.length; i += 200) {
    const { data, error } = await supabase.from("profiles").select("user_id,customer_type,customer_number").in("user_id", customerIds.slice(i, i + 200));
    if (error) throw new Error("Couldn't read customer details. Please try again.");
    for (const p of data) customers.set(p.user_id, { type: p.customer_type, number: p.customer_number });
  }
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const rows = [
    EXPORT_HEADERS.map((value) => ({ value, fontWeight: "bold" as const })),
    ...orders.map((o) => exportRow(o, customers.get(o.customer_id)?.type ?? null, customers.get(o.customer_id)?.number ?? "").map((value) => ({ value }))),
  ];
  const blob = await writeXlsxFile(rows, { sheet: "Orders", columns: EXPORT_COLUMN_WIDTHS.map((width) => ({ width })) }).toBlob();
  return { blob, count: orders.length };
}

/** Excel file of every order in one delivery cycle; `note` says whether the list can still change. */
export function OrderExport({ date, label, note, warn = false }: { date: string | null; label: string; note: string; warn?: boolean }) {
  const exportOrders = useMutation({
    mutationFn: () => buildWorkbook(date),
    onSuccess: (result) => {
      if (!result) { toast.error("There are no orders in this delivery cycle to export."); return; }
      downloadBlob(result.blob, exportFileName(date));
      toast.success(`${result.count} order${result.count === 1 ? "" : "s"} exported.`);
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="export-heading">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div className="min-w-0">
          <h2 id="export-heading" className="text-lg font-semibold">Order list for Excel</h2>
          <p className="mt-1 text-sm text-muted-foreground">Every order in this delivery cycle, one per row. Cancelled orders are listed at the bottom.</p>
        </div>
        <Button className="h-11" disabled={exportOrders.isPending} onClick={() => exportOrders.mutate()}>
          <FileSpreadsheet />{exportOrders.isPending ? "Preparing file…" : label}
        </Button>
      </div>
      <p role="status" className={`mt-3 text-sm ${warn ? "text-destructive" : "text-muted-foreground"}`}>{note}</p>
    </section>
  );
}
