import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { CalendarDays, Plus, RotateCcw } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { cycleClockQuery, cycleSummariesQuery } from "@/lib/cycle-queries";
import { deliveryHolidaysQuery } from "@/lib/holiday-queries";
import { addDays, formatLongDeliveryDate } from "@/lib/delivery-planner";

export function DeliveryHolidays() {
  const { data: clock } = useSuspenseQuery(cycleClockQuery);
  const { data: holidays } = useSuspenseQuery(deliveryHolidaysQuery(clock.today));
  const { data: cycles } = useSuspenseQuery(cycleSummariesQuery);
  const client = useQueryClient();
  const [date, setDate] = useState<Date>();
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const chosen = date ? format(date, "yyyy-MM-dd") : "";
  const refresh = () => Promise.all(["delivery-holidays", "delivery-availability", "delivery-closed-days", "delivery-cycle-clock", "orders"].map((key) => client.invalidateQueries({ queryKey: [key] })));
  const save = useMutation({
    mutationFn: async () => {
      if (!chosen) throw new Error("Choose a holiday date.");
      const { data, error } = await supabase.rpc("add_delivery_holiday", { _date: chosen, _note: note.trim() });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: async (booked) => {
      setDate(undefined); setNote("");
      await refresh();
      toast.success(booked ? `Holiday saved. ${booked} existing bookings are kept; no new orders for this date.` : "Holiday saved. New orders for this date are stopped.");
    },
    onError: (e) => toast.error(e.message),
  });
  const reopen = useMutation({
    mutationFn: async (day: string) => {
      const { error } = await supabase.rpc("remove_delivery_holiday", { _date: day });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => { await refresh(); toast.success("Date reopened. Customers can book it when it is within the booking window."); },
    onError: (e) => toast.error(e.message),
  });
  const busy = save.isPending || reopen.isPending;
  return <div className="space-y-6">
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-bold"><CalendarDays className="text-primary" />Holidays & non-delivery days</h2>
      <p className="mt-2 text-sm text-muted-foreground">Close individual dates, such as a Sunday or Christmas. Customers can still place orders for the next open delivery day.</p>
      <div className="mt-4 rounded-xl bg-secondary p-4 text-sm">Already booked orders keep their original delivery date. Please arrange their delivery separately; they are not moved or cancelled.</div>
      <form className="mt-5 space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
        <div><Label htmlFor="holiday-date">Holiday date</Label><div className="mt-1.5">
          <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><Button id="holiday-date" type="button" variant="outline" className="h-11 w-full justify-start" disabled={busy}><CalendarDays />{chosen ? formatLongDeliveryDate(chosen) : "Choose a holiday date"}</Button></PopoverTrigger>
            <PopoverContent className="w-auto p-0 pointer-events-auto" align="start"><Calendar mode="single" selected={date} onSelect={(day) => { setDate(day); if (day) setOpen(false); }} defaultMonth={new Date(`${clock.today}T12:00:00`)} disabled={{ before: new Date(`${addDays(clock.today, 1)}T00:00:00`), after: new Date(`${addDays(clock.today, 730)}T23:59:59`) }} className="pointer-events-auto" /></PopoverContent>
          </Popover>
        </div><p className="mt-1 text-xs text-muted-foreground">Choose tomorrow or later · Srinagar time</p></div>
        <div><Label htmlFor="holiday-note">Reason (optional)</Label><Input id="holiday-note" maxLength={80} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Christmas" className="mt-1.5 h-11" disabled={busy} /></div>
        <Button type="submit" disabled={!chosen || busy}><Plus />{save.isPending ? "Saving…" : "Add holiday"}</Button>
      </form>
    </section>
    <section><h3 className="text-lg font-semibold">Closed dates</h3><p className="mt-1 text-sm text-muted-foreground">Today and upcoming holidays. Reopen a date to accept new bookings again.</p>
      {!holidays.length ? <p className="mt-4 rounded-xl bg-secondary p-4 text-sm">No holidays scheduled. All dates follow your normal delivery schedule.</p> : <ul className="mt-4 space-y-3">{holidays.map((h) => {
        const cycle = cycles.find((c) => c.date === h.holiday_date);
        const booked = (cycle?.scheduled ?? 0) + (cycle?.onTheWay ?? 0);
        return <li key={h.holiday_date} className="rounded-xl border border-border bg-card p-4"><div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><div className="min-w-0"><p className="font-bold">{formatLongDeliveryDate(h.holiday_date)}</p><p className="mt-1 break-words text-sm text-muted-foreground">{h.note || "Non-delivery day"}</p></div><span className="rounded-full bg-danger-soft px-3 py-1 text-xs font-bold text-destructive">Closed</span></div>{booked > 0 ? <p className="mt-3 text-sm font-semibold text-primary">{booked} existing {booked === 1 ? "booking kept" : "bookings kept"} — arrange delivery for these orders.</p> : null}
          <AlertDialog><AlertDialogTrigger asChild><Button className="mt-3" type="button" variant="outline" size="sm" disabled={busy}><RotateCcw />Reopen {formatLongDeliveryDate(h.holiday_date)}</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Reopen this delivery date?</AlertDialogTitle><AlertDialogDescription>{formatLongDeliveryDate(h.holiday_date)} will no longer be a holiday. The normal cutoff and capacity limits still apply.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep closed</AlertDialogCancel><AlertDialogAction onClick={() => reopen.mutate(h.holiday_date)}>Reopen date</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
        </li>;
      })}</ul>}
    </section>
  </div>;
}