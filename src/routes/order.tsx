import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, Check, CircleCheck, CreditCard, Droplets, MapPin, Pencil, ReceiptText, Recycle, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { format } from "date-fns";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { JarImage } from "@/components/jar-image";
import { QuantityStepper } from "@/components/product-card";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { LocationPicker, type PickedLocation } from "@/components/location-picker";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell } from "@/components/app-shell";
import { CheckoutSignIn } from "@/components/checkout-sign-in";
import { CHECKOUT_DRAFT_KEY, parseCheckoutDraft } from "@/lib/checkout-draft";
import { publicBusinessSettingsQuery } from "@/lib/public-content-queries";
import { myProfileQuery } from "@/lib/profile-queries";
import { myAddressesQuery, savedPlace, initialCheckoutAddress } from "@/lib/address-queries";
import { formatFullAddress, isCompleteAddress } from "@/lib/address-schema";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { orderInputSchema } from "@/lib/order-schema";
import { placeOrder } from "@/lib/orders.functions";
import { useOnlinePayment } from "@/hooks/use-online-payment";
import { trackMetaCheckout } from "@/lib/meta-events";
import type { PaymentMethod } from "@/lib/payments";
import { BUSINESS_MAX_JARS, JAR_PRICE_PAISE, MAX_JARS, businessUnitPricePaise, checkoutChargesPaise, formatRupees, tierRangeLabel, type BusinessPriceTier } from "@/lib/pricing";
import { businessPriceTiersQuery, myDeliveryWindowQuery } from "@/lib/business-order-queries";
import { jarReminder, refillCount } from "@/lib/order-jars";
import { myOrdersQuery } from "@/lib/order-queries";
import { deliveryAvailabilityAtQuery, checkoutSettingsQuery, zoneMapQuery } from "@/lib/delivery-queries";
import { isDeliverable } from "@/lib/zones";
import { closedDeliveryDaysQuery } from "@/lib/holiday-queries";
import { bookingWindowDays, dayHasRoom, firstDayWithRoom, formatLongDeliveryDate, fullyBookedMessage, localDeliveryDate } from "@/lib/delivery-planner";
import type { OrderInput } from "@/lib/order-schema";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/order")({
  head: () => ({
    meta: [
      { title: "Book a water jar — Kolahai Blu" },
      { name: "description", content: "Book a 20 litre water jar for delivery in Srinagar." },
      { property: "og:title", content: "Book a water jar — Kolahai Blu" },
      { property: "og:description", content: "Book a 20 litre water jar for delivery in Srinagar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  // Display-only starting choice carried from a product card; the form and the server still decide everything.
  validateSearch: (search: Record<string, unknown>): { kind?: "refill" | "new"; qty?: number } => {
    const kind = search["kind"];
    const qty = Number(search["qty"]);
    return {
      ...(kind === "refill" || kind === "new" ? { kind } : {}),
      ...(Number.isInteger(qty) && qty >= 1 && qty <= MAX_JARS ? { qty } : {}),
    };
  },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(checkoutSettingsQuery),
      context.queryClient.ensureQueryData(zoneMapQuery),
      context.queryClient.ensureQueryData(publicBusinessSettingsQuery),
    ]);
  },
  component: CheckoutPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

/** A typed quantity beside the +/- buttons, for business orders of many jars. */
function TypedQuantity({ id, value, min, max, onChange }: { id: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText((current) => (current !== "" && Number(current) === value ? current : String(value))); }, [value]);
  return (
    <Input
      id={id}
      inputMode="numeric"
      maxLength={3}
      className="h-11 w-24 text-center font-bold"
      value={text}
      onChange={(e) => {
        const next = e.target.value.replace(/\D/g, "");
        setText(next);
        const n = Number(next);
        if (next !== "" && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

function Stepper({ title, hint, value, min, max, onChange, fewer, more, testId, typed }: { title: string; hint: string; value: number; min: number; max: number; onChange: (n: number) => void; fewer: string; more: string; testId: string; typed?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-2xl bg-secondary/60 p-3.5">
      <div className="min-w-0">
        <p className="font-display font-bold">{title}</p>
        <p className="text-xs text-muted-foreground sm:text-sm">{hint}</p>
      </div>
      <QuantityStepper value={value} min={min} max={max} onChange={onChange} fewer={fewer} more={more} testId={testId} />
      {typed ? (
        <div className="col-span-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <Label htmlFor={`${testId}-typed`} className="text-sm">Or type the number ({min}–{max})</Label>
          <TypedQuantity id={`${testId}-typed`} value={value} min={min} max={max} onChange={onChange} />
        </div>
      ) : null}
    </div>
  );
}

/** One step of the order, as a card with a coloured icon heading. */
function Section({ icon: Icon, tone, title, children }: { icon: LucideIcon; tone: string; title: string; children: ReactNode }) {
  return (
    <div className="rounded-3xl bg-card p-4 shadow-card sm:p-5">
      <p aria-hidden="true" className="mb-4 flex items-center gap-3 font-display text-lg font-bold">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon className="size-5" /></span>
        {title}
      </p>
      {children}
    </div>
  );
}

/** Water and new jar charges shown separately, then the total, exactly as the server will charge them. */
function PriceBreakdown({ quantity, newJars, newJarPrice, unitPrice }: { quantity: number; newJars: number; newJarPrice: number; unitPrice: number }) {
  const { water, jars, total } = checkoutChargesPaise(quantity, unitPrice, newJars, newJarPrice);
  return (
    <dl data-testid="price-breakdown" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-sm">
      <dt>Water · {quantity} × {formatRupees(unitPrice)}</dt>
      <dd className="text-right font-medium">{formatRupees(water)}</dd>
      {newJars > 0 ? <>
        <dt>New {newJars === 1 ? "jar" : "jars"} · {newJars} × {formatRupees(newJarPrice)}</dt>
        <dd className="text-right font-medium">{formatRupees(jars)}</dd>
      </> : null}
      <dt className="mt-1 border-t border-dashed border-input pt-2 font-bold">Total</dt>
      <dd className="mt-1 border-t border-dashed border-input pt-2 text-right font-display text-lg font-extrabold text-primary">{formatRupees(total)}</dd>
    </dl>
  );
}

function ReviewJars({ quantity, newJars, newJarPrice, unitPrice }: { quantity: number; newJars: number; newJarPrice: number; unitPrice: number }) {
  const counts = { quantity, new_jar_quantity: newJars };
  const { reminder, newJarNote } = jarReminder(counts);
  return (
    <>
      <div className="rounded-2xl bg-secondary/60 p-4">
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-primary">{newJars === 0 ? "Water refill" : refillCount(counts) === 0 ? "Water with new jar" : "Water with new jar + refills"}</p>
        <PriceBreakdown quantity={quantity} newJars={newJars} newJarPrice={newJarPrice} unitPrice={unitPrice} />
      </div>
      <div data-testid="jar-reminder" className="rounded-2xl bg-sun-soft p-4 text-sm">
        {reminder ? <p className="font-medium">{reminder}</p> : null}
        {reminder ? <p className="mt-1">Empty jars to keep ready: <strong>{refillCount(counts)}</strong></p> : null}
        {newJarNote ? <p className={reminder ? "mt-2" : "font-medium"}>{newJarNote}</p> : null}
      </div>
    </>
  );
}

/** The business water price for this quantity, or null while the prices are loading or none covers it. */
function businessPriceOrNull(quantity: number, tiers: readonly BusinessPriceTier[] | undefined): number | null {
  if (!tiers || tiers.length === 0) return null;
  try { return businessUnitPricePaise(quantity, tiers); } catch { return null; }
}

const UNSERVED_ADDRESS = "We don't deliver to this address right now. Please choose another delivery location.";

function CheckoutPage() {
  return <AppShell wide><OrderPage /></AppShell>;
}

function OrderPage() {
  const { user, role } = useAuth();
  const userId = user?.id ?? "";
  const { data: addresses = [] } = useQuery({ ...myAddressesQuery(userId), enabled: !!user && role === "customer" });
  const { data: deliverySettings } = useSuspenseQuery(checkoutSettingsQuery);
  const { data: profile } = useQuery({ ...myProfileQuery(userId), enabled: !!user && role === "customer" });
  // Display only: the server and the database decide again who is an approved business.
  const business = profile?.customer_type === "business";
  const approved = business && profile?.business_approval_status === "approved";
  const { data: tiers } = useQuery({ ...businessPriceTiersQuery(userId), enabled: approved });
  const maxJars = approved ? BUSINESS_MAX_JARS : MAX_JARS;
  const { data: zoneMap } = useSuspenseQuery(zoneMapQuery);
  const [authOpen, setAuthOpen] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<OrderInput | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());
  const [review, setReview] = useState<{ mode: "confirm" | "full"; date: string; fullDate: string; input: OrderInput } | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const submitOrder = useServerFn(placeOrder);
  const payOnline = useOnlinePayment();
  const [payment, setPayment] = useState<PaymentMethod>("cod");
  const { data: pastOrders = [] } = useQuery({ ...myOrdersQuery(userId), enabled: !!user && role === "customer" });
  // The admin sets the new jar price; without one, only refills can be ordered.
  const newJarPrice = deliverySettings.new_jar_price_paise ?? 0;
  const canBuyJar = newJarPrice > 0;
  const returning = pastOrders.some((o) => o.status !== "cancelled");
  // Returning customers start on a refill; a first-time customer chooses, so a jar is never charged by default.
  const search = Route.useSearch();
  const [choice, setChoice] = useState<"refill" | "new" | null>(search.kind ?? (returning ? "refill" : null));
  const kind = canBuyJar ? choice : "refill";
  const [refillQty, setRefillQty] = useState(search.qty ?? 1);
  const [newQty, setNewQty] = useState(search.qty ?? 1);
  const [extraRefills, setExtraRefills] = useState(0);
  const newJars = kind === "new" ? Math.min(newQty, maxJars) : 0;
  const quantity = Math.min(kind === "new" ? newQty + extraRefills : refillQty, maxJars);
  // An approved business pays the price step for this order's quantity; everyone else the home price. Null while business prices are unavailable.
  const unitPrice = approved ? businessPriceOrNull(quantity, tiers) : JAR_PRICE_PAISE;
  const shownPrice = unitPrice ?? JAR_PRICE_PAISE;
  const [name, setName] = useState(profile?.customer_type === "business" ? profile.business_name : profile?.customer_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  // The default address is stored on the account, so it follows the customer to any device.
  const saved = initialCheckoutAddress(addresses);
  const savedReady = saved !== null && isCompleteAddress(saved);
  const [editing, setEditing] = useState(!savedReady);
  const [addressId, setAddressId] = useState<string | null>(saved?.id ?? null);
  // The confirmed map pin with the address Google Maps returned for it; the two only ever change together.
  const [place, setPlace] = useState<PickedLocation | null>(savedReady && saved ? savedPlace(saved) : null);
  const [landmark, setLandmark] = useState(saved?.landmark ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  // A saved address may lie in a zone the admin has since switched off.
  const served = place === null || isDeliverable(zoneMap, place);
  // Remaining places per day in the zone of the delivery pin, refreshed as other customers book.
  const point = place ? { lat: place.lat, lng: place.lng } : null;
  const { data: homeDays } = useQuery({ ...deliveryAvailabilityAtQuery(point), placeholderData: keepPreviousData, refetchInterval: 20_000, refetchOnWindowFocus: true, enabled: !approved });
  // An approved business books from its own, longer calendar.
  const { data: businessDays } = useQuery({ ...myDeliveryWindowQuery(userId, point), placeholderData: keepPreviousData, refetchInterval: 20_000, refetchOnWindowFocus: true, enabled: approved });
  const zoneDays = approved ? businessDays : homeDays;
  const noDaysText = approved ? "All delivery days in the next 30 days are fully booked." : "All delivery days this week are fully booked.";
  const { data: closedDays = [] } = useQuery(closedDeliveryDaysQuery);
  // Closed dates stay out of booking calculations but remain visible in the date cards.
  const days = served ? (zoneDays ?? []).filter((day) => !closedDays.includes(day.date)) : [];
  const visibleDays = served ? bookingWindowDays(days, closedDays, approved ? days.length : 3) : [];

  function applyAddress(a: (typeof addresses)[number]) {
    setAddressId(a.id);
    setPlace(savedPlace(a));
    setLandmark(a.landmark);
    setErrors({});
    setEditing(false);
  }

  /** The customer confirmed a new pin: use it for this order and save it as their delivery address. */
  async function confirmPin(next: PickedLocation) {
    // A house number or landmark belongs to the old place once the address itself changes.
    const note = place && place.address !== next.address ? "" : landmark.trim().slice(0, 120);
    if (note !== landmark) setLandmark(note);
    setPlace(next);
    setEditing(false);
    setErrors({});
    if (!user || role !== "customer") return;
    const { data: id, error } = await supabase.rpc("save_default_address", {
      // The database accepts no id (a first address) although the generated type marks it required.
      _id: addressId ?? (null as unknown as string),
      _label: profile?.customer_type === "business" ? "Business" : "Home",
      _address: next.address,
      _locality: next.locality,
      _pin_code: next.pinCode,
      _landmark: note,
      _lat: next.lat,
      _lng: next.lng,
      _formatted_address: next.formattedAddress,
      _city: next.city,
      _place_id: next.placeId ?? (null as unknown as string),
      _address_components: next.components,
    });
    // Placing the order saves it again, so a failure here only delays the save.
    if (error || !id) return;
    setAddressId(id);
    await queryClient.invalidateQueries({ queryKey: ["addresses"] });
  }

  const clearError = (key: string) => setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));

  const mutation = useMutation({
    mutationFn: (variables: { data: OrderInput }) => submitOrder(variables),
    onSuccess: async (result, variables) => {
      if (!result.ok) {
        if (result.reason === "full" || result.reason === "closed") {
          // Someone else took the last places, or the cutoff passed: show the customer the fresh choice.
          setChosenDate(null);
          const input = variables.data;
          const pin = { lat: input.lat, lng: input.lng };
          const fresh = approved ? await queryClient.fetchQuery(myDeliveryWindowQuery(userId, pin)) : await queryClient.fetchQuery(deliveryAvailabilityAtQuery(pin));
          const next = firstDayWithRoom(fresh, input.quantity);
          const first = fresh[0];
          if (result.reason === "full" && next && first) {
            setReview({ mode: "full", date: next.date, fullDate: input.deliveryDate ?? first.date, input });
            return;
          }
        }
        // The admin may have switched this delivery zone off since this page loaded.
        if (result.reason === "zone") {
          await queryClient.invalidateQueries({ queryKey: ["delivery-zone-map"] });
          setEditing(true);
        }
        // The admin may have changed the jar price since this page loaded.
        if (result.reason === "price") await Promise.all([queryClient.invalidateQueries({ queryKey: ["delivery-settings"] }), queryClient.invalidateQueries({ queryKey: ["checkout-settings"] }), queryClient.invalidateQueries({ queryKey: ["business-price-tiers"] })]);
        // The admin may have withdrawn the approval since this page loaded.
        if (result.reason === "approval") await queryClient.invalidateQueries({ queryKey: ["profile"] });
        toast.error(result.error);
        return;
      }
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["orders"] }), queryClient.invalidateQueries({ queryKey: ["delivery-availability"] }), queryClient.invalidateQueries({ queryKey: ["addresses"] }), queryClient.invalidateQueries({ queryKey: ["profile"] })]);
      const booked = result.deliveryDate ? `Order ${result.orderNumber} confirmed for ${formatLongDeliveryDate(result.deliveryDate)}.` : `Order ${result.orderNumber} scheduled.`;
      if (variables.data.paymentMethod === "online") {
        // The order is already booked; an unfinished payment leaves it payable from My orders or at the door.
        const outcome = await payOnline(result.orderId);
        await queryClient.invalidateQueries({ queryKey: ["orders"] });
        if (outcome.paid) toast.success(`Payment received. ${booked}`);
        else toast.warning(`${booked} ${outcome.error ?? "The online payment was not completed. You can pay from My orders or pay the driver at your door."}`, { duration: 10_000 });
      } else {
        toast.success(booked);
      }
      try { sessionStorage.removeItem(CHECKOUT_DRAFT_KEY); } catch { /* Storage is optional. */ }
      await navigate({ to: "/orders" });
    },
    onError: () => toast.error("We couldn't place your order. Please try again."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (editing && place) {
      setErrors({ location: "Confirm the new pin or cancel the address change before placing your order." });
      document.getElementById("delivery-address")?.scrollIntoView({ block: "center" });
      return;
    }
    if (!place) {
      setEditing(true);
      setErrors({ location: "Choose your delivery location on the map and confirm it." });
      document.getElementById("delivery-address")?.scrollIntoView({ block: "center" });
      return;
    }
    if (!served) {
      setEditing(true);
      setErrors({ location: UNSERVED_ADDRESS });
      document.getElementById("delivery-address")?.scrollIntoView({ block: "center" });
      return;
    }
    if (!kind) {
      setErrors({ kind: "Choose Water Refill or Water with New Jar." });
      document.getElementById("order-kind")?.scrollIntoView({ block: "center" });
      return;
    }
    if (unitPrice === null) {
      toast.error("Business prices are not available right now. Please try again in a moment.");
      return;
    }
    const parsed = orderInputSchema.safeParse({
      customerName: name,
      phone,
      address: place.address,
      locality: place.locality,
      city: place.city,
      pinCode: place.pinCode,
      formattedAddress: place.formattedAddress,
      placeId: place.placeId,
      components: place.components,
      landmark,
      ...(addressId ? { addressId } : {}),
      quantity,
      newJars,
      ...(newJars > 0 ? { newJarPricePaise: newJarPrice } : {}),
      // The business price the customer was shown; the server refuses the order if it has changed.
      ...(approved ? { unitPricePaise: unitPrice } : {}),
      lat: place.lat,
      lng: place.lng,
      paymentMethod: payment,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        next[key] ??= issue.message;
      }
      setErrors(next);
      if (next["address"] || next["locality"] || next["pinCode"]) setEditing(true);
      return;
    }
    setErrors({});
    const first = days[0];
    const target = days.find((d) => d.date === chosenDate) ?? first;
    const next = firstDayWithRoom(days, parsed.data.quantity);
    if (!target || !first || !next) {
      toast.error(`${noDaysText} Please contact Kolahai support.`);
      return;
    }
    // The delivery date is always shown and confirmed before the order is sent.
    void trackMetaCheckout(checkoutChargesPaise(parsed.data.quantity, unitPrice, parsed.data.newJars, newJarPrice).total / 100);
    setReview(dayHasRoom(target, parsed.data.quantity)
      ? { mode: "confirm", date: target.date, fullDate: target.date, input: parsed.data }
      : { mode: "full", date: next.date, fullDate: target.date, input: parsed.data });
  }

  function confirmReview() {
    if (!review) return;
    const input = { ...review.input, deliveryDate: review.date };
    if (!user || role !== "customer" || !profile?.customer_type) {
      setPendingOrder(input);
      setAuthOpen(true);
    } else {
      mutation.mutate({ data: input });
    }
    setReview(null);
  }

  // Restore only a short-lived draft in this tab. Account data remains in Cloud.
  useEffect(() => {
    try {
      const draft = parseCheckoutDraft(sessionStorage.getItem(CHECKOUT_DRAFT_KEY), Date.now());
      if (draft) {
        setChoice(draft.choice); setRefillQty(draft.refillQty); setNewQty(draft.newQty); setExtraRefills(draft.extraRefills);
        setName(draft.name); setPhone(draft.phone); setLandmark(draft.landmark); setPayment(draft.payment); setChosenDate(draft.chosenDate);
        setPlace(draft.place); setEditing(!draft.place);
      }
    } catch { /* Storage can be unavailable; the in-page draft still survives a popup. */ }
    setDraftReady(true);
  }, []);

  useEffect(() => {
    if (!draftReady || !profile) return;
    setName((current) => current || (profile.customer_type === "business" ? profile.business_name : profile.customer_name));
    setPhone((current) => current || profile.phone);
    if (saved && isCompleteAddress(saved) && !place) {
      setPlace(savedPlace(saved)); setAddressId(saved.id); setLandmark(saved.landmark); setEditing(false);
    }
    if (returning) setChoice((current) => current ?? "refill");
  }, [draftReady, profile, saved, returning, place]);

  useEffect(() => {
    if (!draftReady) return;
    try {
      sessionStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), choice, refillQty, newQty, extraRefills, name, phone, landmark, payment, chosenDate, place }));
    } catch { /* No persistent browser storage is required to order. */ }
  }, [draftReady, choice, refillQty, newQty, extraRefills, name, phone, landmark, payment, chosenDate, place]);

  const selectedDay = days.find((d) => d.date === chosenDate && dayHasRoom(d, quantity)) ?? (days[0] && dayHasRoom(days[0], quantity) ? days[0] : null);
  const nextDay = firstDayWithRoom(days, quantity);
  const businessCalendarDays = approved ? visibleDays : [];
  const businessCalendarStart = businessCalendarDays[0]?.date;
  const businessCalendarEnd = businessCalendarDays[businessCalendarDays.length - 1]?.date;
  const businessCalendarByDate = new Map(businessCalendarDays.map((day) => [day.date, day]));
  const calendarFocusDate = approved ? selectedDay?.date ?? businessCalendarStart : undefined;
  useEffect(() => {
    if (!approved || !calendarFocusDate) return;
    setCalendarMonth(new Date(`${calendarFocusDate}T12:00:00`));
  }, [approved, calendarFocusDate]);

  const err = (key: string) =>
    errors[key] ? <p className="mt-1.5 rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-destructive">{errors[key]}</p> : null;

  const optionClass = (on: boolean) =>
    `relative cursor-pointer rounded-2xl border-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${on ? "border-primary bg-secondary" : "border-transparent bg-secondary/50 hover:border-sky"}`;
  const tick = <span aria-hidden="true" className="absolute top-2.5 right-2.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-3.5" /></span>;

  // A business that is waiting for approval, or was not approved, cannot order; the server and the database refuse it too.
  if (business && !approved) {
    const rejected = profile?.business_approval_status === "rejected";
    return (
      <section data-testid="business-not-approved" className="mx-auto max-w-xl rounded-3xl bg-card p-6 shadow-card">
        <h1 className="text-2xl font-extrabold">{rejected ? "Business ordering is not available" : "Waiting for approval"}</h1>
        <p className="my-4 text-sm">{rejected ? "Your business registration was not approved, so orders cannot be placed from this account." : "You can place business orders as soon as the Kolahai Blu team approves your registration."}</p>
        <Button asChild className="h-11 rounded-full"><Link to="/business-account">My business account</Link></Button>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]" noValidate>
      <div className="flex min-w-0 flex-col gap-4">
      <div className="bg-lake shadow-float relative isolate grid grid-cols-[minmax(0,1fr)_auto] items-end overflow-hidden rounded-[2rem] text-primary-foreground">
        <div aria-hidden="true" className="absolute -right-10 -bottom-20 -z-10 size-52 rounded-full bg-primary-foreground/20" />
        <div className="px-5 py-5 sm:px-7 sm:py-6">
          <h1 className="text-3xl font-extrabold">{approved ? "Business order" : "Book a jar"}</h1>
          <p className="mt-1 text-sm font-medium opacity-95 sm:text-base">
            {approved ? `20 L jars at business prices, up to ${BUSINESS_MAX_JARS} per order, delivery included.` : `${formatRupees(JAR_PRICE_PAISE)} per 20 L jar of water, delivery included.`}
          </p>
        </div>
        <JarImage eager className="mt-3 mr-4 h-28 w-auto sm:mr-8 sm:h-32" />
      </div>

      <div id="delivery-address">
      {!editing && place ? (
        <Section icon={MapPin} tone="bg-primary text-primary-foreground" title="Delivering to">
        <section aria-label="Delivery address">
          <p className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 rounded-2xl bg-secondary/60 p-3.5">
            <MapPin className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <span data-testid="saved-address" className="min-w-0 font-display text-base leading-snug font-bold">{formatFullAddress({ address: place.address, locality: place.locality, pin_code: place.pinCode })}</span>
          </p>
          {!served ? <p data-testid="unserved-address" role="alert" className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-destructive">{UNSERVED_ADDRESS}</p> : null}
          <p className="mt-2 text-xs text-muted-foreground">From the exact pin you confirmed on Google Maps. The driver is guided to that pin.</p>
          <div className="mt-3">
            <Label htmlFor="landmark">House / flat number or landmark (optional)</Label>
            <Input id="landmark" className="mt-1.5 h-11" maxLength={120} placeholder="e.g. House 12, blue gate" value={landmark} onChange={(e) => setLandmark(e.target.value)} />
          </div>
          <Button type="button" variant="secondary" className="mt-3 h-11 w-full rounded-full" onClick={() => setEditing(true)}><Pencil />Change Delivery Address</Button>
        </section>
        </Section>
      ) : (
        <Section icon={MapPin} tone="bg-primary text-primary-foreground" title="Delivery address">
        <fieldset className="flex flex-col gap-4">
          <legend className="sr-only">Delivery address</legend>
          <p className="rounded-2xl bg-secondary/60 px-3.5 py-2.5 text-sm text-secondary-foreground">
            {place ? "Move the pin and confirm it. Your address changes only after you confirm." : "Place the pin on your exact delivery spot once — we save it to your account for every future order."}
          </p>
          {addresses.length > 1 ? (
            <div>
              <Label htmlFor="saved-address">Use another saved address</Label>
              <select id="saved-address" value="" className="mt-1.5 h-11 w-full rounded-xl border border-input bg-card px-3 text-sm" onChange={(e) => {
                const selected = addresses.find((a) => a.id === e.target.value);
                if (selected) applyAddress(selected);
              }}>
                <option value="" disabled>Choose a saved address</option>
                {addresses.map((a) => <option key={a.id} value={a.id}>{a.label} · {a.address}</option>)}
              </select>
            </div>
          ) : null}
          <LocationPicker
            initial={place ? { lat: place.lat, lng: place.lng } : null}
            onConfirm={(next) => void confirmPin(next)}
            {...(place ? { onCancel: () => setEditing(false), cancelLabel: "Keep my saved address" } : {})}
          />
          {err("location")}
        </fieldset>
        </Section>
      )}
      </div>

      {canBuyJar ? (
        <Section icon={Droplets} tone="bg-primary text-primary-foreground" title="What do you need?">
        <fieldset id="order-kind">
          <legend className="sr-only">What do you need?</legend>
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Order type">
            {([
              { id: "refill", title: "Water Refill", price: `${formatRupees(shownPrice)} per jar`, text: "I already have a 20 L jar. I will return one empty jar for every refill." },
              { id: "new", title: "Water with New Jar", price: `${formatRupees(shownPrice)} water + ${formatRupees(newJarPrice)} per new jar`, text: "I do not have a 20 L jar. Bring a new jar filled with water." },
            ] as const).map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={kind === o.id}
                onClick={() => { setChoice(o.id); clearError("kind"); }}
                className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 p-3 ${optionClass(kind === o.id)}`}
              >
                <span className={`flex h-20 w-16 items-end justify-center overflow-hidden rounded-xl pt-2 ${o.id === "new" ? "bg-sun-fade" : "bg-card"}`}>
                  <JarImage className="h-16 w-auto drop-shadow-none" />
                </span>
                <span className="min-w-0 pr-5">
                  <span className="block font-display font-bold">{o.title}</span>
                  <span className="block text-sm font-bold text-primary">{o.price}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{o.text}</span>
                </span>
                {kind === o.id ? tick : null}
              </button>
            ))}
          </div>
          {err("kind")}
        </fieldset>
        </Section>
      ) : null}

      {kind ? (
        <Section icon={Recycle} tone="bg-sky text-navy" title="How many jars?">
          {approved && tiers && tiers.length > 0 ? (
            <div className="mb-3">
              <p className="mb-2 text-sm font-bold">Business water price, by the jars in this order</p>
              <ul data-testid="business-prices" className="grid grid-cols-3 gap-2">
                {tiers.map((t) => {
                  const on = t.min_jars <= quantity && (t.max_jars === null || t.max_jars >= quantity);
                  return (
                    <li key={t.min_jars} {...(on ? { "aria-current": "true" as const } : {})} className={`rounded-2xl border-2 px-2 py-2 text-center ${on ? "border-primary bg-secondary" : "border-transparent bg-secondary/50"}`}>
                      <span className="block text-xs text-muted-foreground">{tierRangeLabel(t)}</span>
                      <span className="block font-display text-lg font-extrabold text-primary">{formatRupees(t.unit_price_paise)}</span>
                      <span className="block text-xs">per jar</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-col gap-3">
            {kind === "refill" ? (
              <Stepper title="How many refills?" hint={`Up to ${maxJars} per order · one empty jar back for each`} value={Math.min(refillQty, maxJars)} min={1} max={maxJars} onChange={setRefillQty} fewer="Fewer jars" more="More jars" testId="quantity" typed={approved} />
            ) : (
              <>
                <Stepper title="New jars with water" hint={`${formatRupees(shownPrice + newJarPrice)} each · no empty jar needed`} value={newJars} min={1} max={maxJars - extraRefills} onChange={setNewQty} fewer="Fewer new jars" more="More new jars" testId="new-jars" typed={approved} />
                <Stepper title="Refills for jars you already have" hint={`${formatRupees(shownPrice)} each · optional`} value={quantity - newJars} min={0} max={maxJars - newJars} onChange={setExtraRefills} fewer="Fewer refills" more="More refills" testId="extra-refills" typed={approved} />
              </>
            )}
          </div>
        </Section>
      ) : null}

      <Section icon={CalendarDays} tone="bg-sun text-sun-foreground" title="Delivery day">
      <fieldset>
        <legend className="sr-only">Delivery day</legend>
        {approved ? (
          <div data-testid="business-delivery-calendar" className="rounded-2xl border border-input bg-secondary/30 p-2">
            <Calendar
              mode="single"
              selected={selectedDay ? new Date(`${selectedDay.date}T12:00:00`) : undefined}
              onSelect={(date) => { if (date) setChosenDate(format(date, "yyyy-MM-dd")); }}
              month={calendarMonth}
              onMonthChange={setCalendarMonth}
              {...(businessCalendarStart ? { startMonth: new Date(`${businessCalendarStart}T12:00:00`) } : {})}
              {...(businessCalendarEnd ? { endMonth: new Date(`${businessCalendarEnd}T12:00:00`) } : {})}
              disabled={(date) => {
                const day = businessCalendarByDate.get(format(date, "yyyy-MM-dd"));
                return !day || day.holiday || !dayHasRoom(day, quantity);
              }}
              showOutsideDays={false}
              className="pointer-events-auto w-full"
              classNames={{ root: "w-full" }}
              aria-label="Business delivery day calendar"
            />
            <p className="px-2 pt-2 pb-1 text-xs text-muted-foreground">Choose an available date. Closed and fully booked dates are disabled.</p>
          </div>
        ) : (
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Delivery day">
          {visibleDays.map((d) => {
            const room = !d.holiday && dayHasRoom(d, quantity);
            const active = !d.holiday && selectedDay?.date === d.date;
            return (
              <button
                key={d.date}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={!room}
                onClick={() => setChosenDate(d.date)}
                className={`px-3.5 py-3 text-sm ${optionClass(active)}`}
              >
                <span className="block pr-5 font-bold">{formatLongDeliveryDate(d.date).replace(/ \d{4}$/, "")}</span>
                <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${room ? "bg-success-soft text-success" : "bg-danger-soft text-destructive"}`}>
                  {d.holiday ? "The day slot is booked" : d.remaining === 0 ? "Fully booked" : !room ? `Only ${d.remaining} jars left` : d.remaining !== null && d.remaining <= 20 ? `${d.remaining} jars left` : "Available"}
                </span>
                {active ? tick : null}
              </button>
            );
          })}
        </div>
        )}
        <p data-testid="delivery-summary" className="mt-3 flex items-start gap-2 text-sm font-bold text-primary">
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{!place ? "Confirm your delivery location to see available dates." : !served ? "Delivery isn't available for your saved address right now." : !zoneDays ? "Checking available delivery dates…" : selectedDay ? `Delivery on ${formatLongDeliveryDate(selectedDay.date)}` : nextDay && days[0] ? fullyBookedMessage(localDeliveryDate(), days[0].date, nextDay.date).replace(" Would you like to proceed?", "") : noDaysText}</span>
        </p>
        {closedDays.length > 0 ? <p className="mt-2 rounded-xl bg-secondary p-3 text-sm text-primary">Closed for delivery: {closedDays.map(formatLongDeliveryDate).join(" · ")}. Choose one of the open dates above.</p> : null}
        <p className="mt-1 text-xs text-muted-foreground">Daily cutoff {deliverySettings.cutoff_time.slice(0, 5)} · Srinagar time. Holiday dates are shown but cannot be booked. {approved ? "Business accounts can book up to 30 days ahead. " : ""}You confirm the date before the order is placed.</p>
      </fieldset>
      </Section>

      <Section icon={UserRound} tone="bg-success text-primary-foreground" title="Your details">
      <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <Label htmlFor="name">{approved ? "Business name" : "Your name"}</Label>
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
      </div>
      </Section>
      </div>

      <div className="flex flex-col gap-4 lg:sticky lg:top-20">
      <div className="rounded-3xl bg-card p-4 shadow-card sm:p-5">
        <p className="mb-4 flex items-center gap-3 font-display text-lg font-bold">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sun text-sun-foreground"><ReceiptText className="size-5" aria-hidden="true" /></span>
          Order summary
        </p>
        {kind && unitPrice !== null ? <PriceBreakdown quantity={quantity} newJars={newJars} newJarPrice={newJarPrice} unitPrice={unitPrice} /> : null}
        <fieldset className="mt-4">
          <legend className="mb-2 text-sm font-bold">How would you like to pay?</legend>
          <div className="grid gap-2" role="radiogroup" aria-label="Payment method">
            {([
              { id: "cod", icon: Wallet, title: "Pay on delivery", text: "Cash or UPI to the driver at your door." },
              { id: "online", icon: CreditCard, title: "Pay online now", text: "UPI, cards or netbanking, right after you confirm." },
            ] as const).map((o) => (
              <button key={o.id} type="button" role="radio" aria-checked={payment === o.id} onClick={() => setPayment(o.id)} className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-3.5 py-3 ${optionClass(payment === o.id)}`}>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-primary"><o.icon className="size-5" aria-hidden="true" /></span>
                <span className="min-w-0 pr-5">
                  <span className="block font-display font-bold">{o.title}</span>
                  <span className="block text-xs text-muted-foreground">{o.text}</span>
                </span>
                {payment === o.id ? tick : null}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="bg-lake mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-4 py-3 text-primary-foreground">
          <span className="text-sm font-semibold">{payment === "online" ? "Pay online after confirming" : "Pay the driver on delivery"}</span>
          <span data-testid="total" className="font-display text-3xl font-extrabold">
            {kind && unitPrice !== null ? formatRupees(checkoutChargesPaise(quantity, unitPrice, newJars, newJarPrice).total) : "—"}
          </span>
        </div>
        {kind ? <p data-testid="empties-due" className="mt-2 flex items-start gap-2 rounded-xl bg-sun-soft px-3 py-2 text-sm font-semibold"><Recycle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{quantity - newJars > 0 ? `Empty jars to hand to the driver: ${quantity - newJars}` : "No empty jar to return on this delivery."}</span></p> : null}
      </div>

      <Button type="submit" variant="sun" size="lg" className="h-14 rounded-full text-base shadow-float" disabled={mutation.isPending || !draftReady}>
        {mutation.isPending ? (payment === "online" ? "Booking and opening payment…" : "Placing order…") : "Place order"}
      </Button>
      </div>

      <CheckoutSignIn open={authOpen} onClose={() => { setAuthOpen(false); setPendingOrder(null); }} name={name} phone={phone} address={place?.address ?? ""} landmark={landmark} onReady={(details) => {
        if (!pendingOrder) return;
        setName(details.name); setPhone(details.phone);
        mutation.mutate({ data: { ...pendingOrder, customerName: details.name, phone: details.phone } });
        setPendingOrder(null); setAuthOpen(false);
      }} />
      <AlertDialog open={review !== null} onOpenChange={(open) => { if (!open) setReview(null); }}>
        <AlertDialogContent className="max-h-[92svh] overflow-y-auto rounded-3xl">
          {review ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{review.mode === "full" ? "Delivery day fully booked" : "Confirm your order"}</AlertDialogTitle>
                <AlertDialogDescription>
                  {review.mode === "full"
                    ? fullyBookedMessage(localDeliveryDate(), review.fullDate, review.date)
                    : review.input.paymentMethod === "online" ? "Check your order below. The secure payment screen opens after you confirm." : "Check your order below. You pay the driver at your door."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <ReviewJars quantity={review.input.quantity} newJars={review.input.newJars} newJarPrice={review.input.newJarPricePaise ?? 0} unitPrice={review.input.unitPricePaise ?? JAR_PRICE_PAISE} />
              <div className="rounded-2xl bg-secondary/60 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-primary">Delivery address</p>
                <p data-testid="confirm-address" className="mt-1 text-sm font-medium">
                  {formatFullAddress({ address: review.input.address, locality: review.input.locality, pin_code: review.input.pinCode })}
                  {review.input.landmark ? ` · ${review.input.landmark}` : ""}
                </p>
              </div>
              <div className="bg-lake rounded-2xl p-4 text-primary-foreground">
                <p className="text-xs font-bold uppercase tracking-wide opacity-90">Delivery date</p>
                <p data-testid="confirm-date" className="font-display text-xl font-extrabold">{formatLongDeliveryDate(review.date)}</p>
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel className="h-11 rounded-full">{review.mode === "full" ? "Cancel and return to ordering" : "Go back"}</AlertDialogCancel>
                <AlertDialogAction className="h-11 rounded-full" onClick={confirmReview}>{review.mode === "full" ? "Proceed with this delivery date" : review.input.paymentMethod === "online" ? "Confirm and pay online" : "Confirm order"}</AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
