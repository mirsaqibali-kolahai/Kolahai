import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { requireArea } from "@/lib/role-guard";
import { myProfileQuery } from "@/lib/profile-queries";
import { myAddressesQuery } from "@/lib/address-queries";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { getCurrentPosition } from "@/lib/geo";
import { orderInputSchema } from "@/lib/order-schema";
import { placeOrder } from "@/lib/orders.functions";
import { JAR_PRICE_PAISE, MAX_JARS, formatRupees } from "@/lib/pricing";
import type { Point } from "@/lib/route";
import { isInSrinagar } from "@/lib/srinagar";
import { deliveryAvailabilityQuery, deliverySettingsQuery } from "@/lib/delivery-queries";
import { dayHasRoom, firstDayWithRoom, formatLongDeliveryDate, fullyBookedMessage, localDeliveryDate } from "@/lib/delivery-planner";
import type { OrderInput } from "@/lib/order-schema";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/order")({
  head: () => ({
    meta: [
      { title: "Book a water jar — Kolahai" },
      { name: "description", content: "Book a 20 litre water jar for delivery in Srinagar." },
      { property: "og:title", content: "Book a water jar — Kolahai" },
      { property: "og:description", content: "Book a 20 litre water jar for delivery in Srinagar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: ({ context }) => requireArea(context.queryClient, context.userId, "customer"),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(myProfileQuery(context.userId)), context.queryClient.ensureQueryData(myAddressesQuery(context.userId)), context.queryClient.ensureQueryData(deliverySettingsQuery), context.queryClient.ensureQueryData(deliveryAvailabilityQuery)]),
  component: OrderPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function OrderPage() {
  const { userId } = Route.useRouteContext();
  const { data: addresses } = useSuspenseQuery(myAddressesQuery(userId));
  const { data: deliverySettings } = useSuspenseQuery(deliverySettingsQuery);
  const { data: profile } = useSuspenseQuery(myProfileQuery(userId));
  // Remaining places per day, refreshed as other customers book.
  const { data: days } = useSuspenseQuery({ ...deliveryAvailabilityQuery, refetchInterval: 20_000, refetchOnWindowFocus: true });
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const [review, setReview] = useState<{ mode: "confirm" | "full"; date: string; fullDate: string; input: OrderInput } | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const place = useServerFn(placeOrder);
  const [quantity, setQuantity] = useState(1);
  const [name, setName] = useState(profile.customer_type === "business" ? profile.business_name : profile.customer_name);
  const [phone, setPhone] = useState(profile.phone);
  const [address, setAddress] = useState(profile.address);
  const [landmark, setLandmark] = useState(profile.landmark);
  const [location, setLocation] = useState<Point | null>(null);
  const [locating, setLocating] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const outside = location !== null && !isInSrinagar(location.lat, location.lng);

  const mutation = useMutation({
    mutationFn: (variables: { data: OrderInput }) => place(variables),
    onSuccess: async (result, variables) => {
      if (!result.ok) {
        if (result.reason === "full" || result.reason === "closed") {
          // Someone else took the last places, or the cutoff passed: show the customer the fresh choice.
          setChosenDate(null);
          const fresh = await queryClient.fetchQuery(deliveryAvailabilityQuery);
          const input = variables.data;
          const next = firstDayWithRoom(fresh, input.quantity);
          const first = fresh[0];
          if (result.reason === "full" && next && first) {
            setReview({ mode: "full", date: next.date, fullDate: input.deliveryDate ?? first.date, input });
            return;
          }
        }
        toast.error(result.error);
        return;
      }
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["orders"] }), queryClient.invalidateQueries({ queryKey: ["delivery-availability"] })]);
      toast.success(result.deliveryDate ? `Order ${result.orderNumber} confirmed for ${formatLongDeliveryDate(result.deliveryDate)}.` : `Order ${result.orderNumber} scheduled.`);
      await navigate({ to: "/orders" });
    },
    onError: () => toast.error("We couldn't place your order. Please try again."),
  });

  async function locate() {
    setLocating(true);
    try {
      setLocation(await getCurrentPosition());
      setErrors((e) => ({ ...e, location: "" }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't get your location.");
    } finally {
      setLocating(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!location) {
      setErrors({ location: "Share your delivery location so the driver can find you." });
      return;
    }
    if (outside) return;
    const parsed = orderInputSchema.safeParse({
      customerName: name,
      phone,
      address,
      landmark,
      quantity,
      lat: location.lat,
      lng: location.lng,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const first = days[0];
    const target = days.find((d) => d.date === chosenDate) ?? first;
    const next = firstDayWithRoom(days, parsed.data.quantity);
    if (!target || !first || !next) {
      toast.error("All delivery days this week are fully booked. Please contact Kolahai support.");
      return;
    }
    // The delivery date is always shown and confirmed before the order is sent.
    setReview(dayHasRoom(target, parsed.data.quantity)
      ? { mode: "confirm", date: target.date, fullDate: target.date, input: parsed.data }
      : { mode: "full", date: next.date, fullDate: target.date, input: parsed.data });
  }

  function confirmReview() {
    if (!review) return;
    mutation.mutate({ data: { ...review.input, deliveryDate: review.date } });
    setReview(null);
  }

  const selectedDay = days.find((d) => d.date === chosenDate && dayHasRoom(d, quantity)) ?? (days[0] && dayHasRoom(days[0], quantity) ? days[0] : null);
  const nextDay = firstDayWithRoom(days, quantity);

  const err = (key: string) =>
    errors[key] ? <p className="mt-1 text-sm text-destructive">{errors[key]}</p> : null;

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 pt-2" noValidate>
      <div>
        <h1 className="text-3xl font-bold">Book a jar</h1>
        <p className="mt-1 text-muted-foreground">
          {formatRupees(JAR_PRICE_PAISE)} per 20 L jar, delivery included.
        </p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-2xl border border-border bg-card p-4">
        <div className="min-w-0">
          <p className="font-display font-semibold">How many jars?</p>
          <p className="text-sm text-muted-foreground">Up to {MAX_JARS} per order</p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Fewer jars"
            disabled={quantity <= 1}
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
          >
            <Minus />
          </Button>
          <span data-testid="quantity" className="w-6 text-center font-display text-2xl font-bold">
            {quantity}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="More jars"
            disabled={quantity >= MAX_JARS}
            onClick={() => setQuantity((q) => Math.min(MAX_JARS, q + 1))}
          >
            <Plus />
          </Button>
        </div>
      </div>

      <fieldset className="rounded-2xl border border-border bg-card p-4">
        <legend className="px-1 font-display font-semibold">Delivery day</legend>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Delivery day">
          {days.slice(0, 3).map((d) => {
            const room = dayHasRoom(d, quantity);
            const active = selectedDay?.date === d.date;
            return (
              <button
                key={d.date}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={!room}
                onClick={() => setChosenDate(d.date)}
                className={`rounded-xl border px-3 py-2.5 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${active ? "border-primary bg-secondary" : "border-border bg-background hover:border-primary"}`}
              >
                <span className="block font-semibold">{formatLongDeliveryDate(d.date).replace(/ \d{4}$/, "")}</span>
                <span className={`block text-xs ${room ? "text-muted-foreground" : "text-destructive"}`}>
                  {d.remaining === 0 ? "Fully booked" : !room ? `Only ${d.remaining} jars left` : d.remaining !== null && d.remaining <= 20 ? `${d.remaining} jars left` : "Available"}
                </span>
              </button>
            );
          })}
        </div>
        <p data-testid="delivery-summary" className="mt-3 text-sm font-medium text-primary">
          {selectedDay ? `Delivery on ${formatLongDeliveryDate(selectedDay.date)}` : nextDay && days[0] ? fullyBookedMessage(localDeliveryDate(), days[0].date, nextDay.date).replace(" Would you like to proceed?", "") : "All delivery days this week are fully booked."}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">Daily cutoff {deliverySettings.cutoff_time.slice(0, 5)} · Srinagar time. You confirm the date before the order is placed.</p>
      </fieldset>

      {addresses.length > 0 ? (
        <div>
          <Label htmlFor="saved-address">Saved address</Label>
          <select id="saved-address" defaultValue="" className="mt-1.5 h-11 w-full rounded-md border border-input bg-background px-3 text-sm" onChange={(e) => {
            const selected = addresses.find((a) => a.id === e.target.value);
            if (!selected) return;
            setAddress(selected.address);
            setLandmark(selected.landmark);
            setLocation({ lat: selected.lat, lng: selected.lng });
          }}>
            <option value="">Choose an address</option>
            {addresses.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </div>
      ) : null}
      <div>
        <Label htmlFor="name">Your name</Label>
        <Input id="name" className="mt-1.5 h-11" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        {err("customerName")}
      </div>
      <div>
        <Label htmlFor="phone">Mobile number</Label>
        <Input
          id="phone"
          className="mt-1.5 h-11"
          inputMode="numeric"
          maxLength={10}
          placeholder="10-digit number"
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
          autoComplete="tel-national"
        />
        {err("phone")}
      </div>
      <div>
        <Label htmlFor="address">Delivery address</Label>
        <Textarea
          id="address"
          className="mt-1.5"
          rows={2}
          placeholder="House, street, area"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          autoComplete="street-address"
        />
        {err("address")}
      </div>
      <div>
        <Label htmlFor="landmark">Landmark (optional)</Label>
        <Input id="landmark" className="mt-1.5 h-11" value={landmark} onChange={(e) => setLandmark(e.target.value)} />
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        <p className="font-display font-semibold">Delivery location</p>
        <p className="text-sm text-muted-foreground">
          Stand where you want the jar delivered, then share your location. The driver follows it.
        </p>
        <Button type="button" variant="secondary" className="mt-3 h-11 w-full" onClick={locate} disabled={locating}>
          <LocateFixed />
          {locating ? "Finding you…" : location ? "Update my location" : "Use my current location"}
        </Button>
        {location && !outside ? (
          <p className="mt-2 text-sm text-success">Location saved — you're inside our delivery area.</p>
        ) : null}
        {outside ? (
          <p className="mt-2 text-sm text-destructive">
            This location is outside Srinagar. We only deliver inside Srinagar.
          </p>
        ) : null}
        {err("location")}
      </div>

      <div className="rounded-2xl bg-secondary p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-secondary-foreground">Pay the driver on delivery</span>
          <span data-testid="total" className="font-display text-3xl font-extrabold text-primary">
            {formatRupees(quantity * JAR_PRICE_PAISE)}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">Cash or UPI at your door.</p>
      </div>

      <Button type="submit" size="lg" className="h-12 rounded-full text-base" disabled={mutation.isPending || outside}>
        {mutation.isPending ? "Placing order…" : "Place order"}
      </Button>

      <AlertDialog open={review !== null} onOpenChange={(open) => { if (!open) setReview(null); }}>
        <AlertDialogContent>
          {review ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{review.mode === "full" ? "Delivery day fully booked" : "Confirm your order"}</AlertDialogTitle>
                <AlertDialogDescription>
                  {review.mode === "full"
                    ? fullyBookedMessage(localDeliveryDate(), review.fullDate, review.date)
                    : `${review.input.quantity} × 20 L jar · ${formatRupees(review.input.quantity * JAR_PRICE_PAISE)}, paid to the driver at your door.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="rounded-xl bg-secondary p-4">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Delivery date</p>
                <p data-testid="confirm-date" className="font-display text-xl font-bold text-primary">{formatLongDeliveryDate(review.date)}</p>
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel>{review.mode === "full" ? "Cancel and return to ordering" : "Go back"}</AlertDialogCancel>
                <AlertDialogAction onClick={confirmReview}>{review.mode === "full" ? "Proceed with this delivery date" : "Confirm order"}</AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
