import { useCallback, useRef, useState } from "react";
import { Bell, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOrdersLive } from "./cycle-dashboard";
import { enableOrderChime, playOrderChime } from "@/lib/order-chime";
import { formatRupees } from "@/lib/pricing";
import { toast } from "sonner";

export function OrderAlerts() {
  const [enabled, setEnabled] = useState(false);
  const enabledRef = useRef(false);
  const seen = useRef(new Set<string>());
  const [latest, setLatest] = useState<{ number: string; quantity: number; total: number } | null>(null);
  const onBooked = useCallback((row: Record<string, unknown>) => {
    const id = row["id"], number = row["order_number"], quantity = row["quantity"], total = row["total_paise"];
    if (typeof id !== "string" || typeof number !== "string" || typeof quantity !== "number" || typeof total !== "number" || seen.current.has(id)) return;
    seen.current.add(id);
    if (seen.current.size > 200) { const first = seen.current.values().next().value; if (first) seen.current.delete(first); }
    setLatest({ number, quantity, total });
    toast.success(`New order booked: ${number}`, { description: `${quantity} jars · ${formatRupees(total)}`, duration: 10000 });
    if (enabledRef.current) playOrderChime();
  }, []);
  useOrdersLive(onBooked);
  async function enable() {
    if (!await enableOrderChime()) { toast.error("Sound couldn't start. Check your browser sound settings."); return; }
    enabledRef.current = true;
    setEnabled(true);
    playOrderChime();
  }
  return <section aria-label="New order notifications" className="mt-4 rounded-2xl bg-secondary p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0"><p className="flex items-center gap-2 font-semibold"><Bell className="h-4 w-4 shrink-0" />New order alerts</p><p className="mt-1 text-xs text-muted-foreground">Keep this dashboard open for live alerts. Enable sound each time you open it; phone sleep or browser restrictions can silence it.</p></div>
      {enabled ? <div className="flex gap-2"><Button size="sm" variant="outline" onClick={playOrderChime}>Test chime</Button><Button size="sm" variant="ghost" onClick={() => { enabledRef.current = false; setEnabled(false); }}>Mute chime</Button></div> : <Button size="sm" variant="outline" onClick={() => void enable()}><Volume2 />Enable chime</Button>}
    </div>
    {latest ? <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card p-3"><p><strong>New order: {latest.number}</strong><span className="block text-sm">{latest.quantity} jars · {formatRupees(latest.total)}</span></p><Button size="sm" variant="ghost" onClick={() => setLatest(null)}>Dismiss alert</Button></div> : null}
  </section>;
}
