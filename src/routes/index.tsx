import { Suspense, type ReactNode } from "react";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarCheck, Droplets, FlaskConical, MapPin, PackageCheck, Recycle, ShoppingBag, Truck, Wallet, type LucideIcon } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { FacilitySection } from "@/components/facility-section";
import { SiteFooter, SiteHeader, useOrderTarget } from "@/components/site-chrome";
import { JarImage } from "@/components/jar-image";
import { Button } from "@/components/ui/button";
import { authQueryOptions } from "@/hooks/use-auth";
import { usePressSound } from "@/hooks/use-press-sound";
import { JAR_PRICE_PAISE, formatRupees } from "@/lib/pricing";
import { publicBusinessSettingsQuery } from "@/lib/public-content-queries";
import { primaryRole } from "@/lib/roles";
import { supabase } from "@/integrations/supabase/client";

const title = "Kolahai Blu — A better way to get your water.";
const description = `20 litre water jars for ${formatRupees(JAR_PRICE_PAISE)} per jar, delivered to your doorstep in Srinagar. Pay at your door.`;

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  // The session lives in the browser, so only a client load can see it: a signed-in customer
  // skips the storefront and opens on their own dashboard. Staff keep the homepage.
  beforeLoad: async ({ context }) => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    const auth = await context.queryClient.fetchQuery({ ...authQueryOptions, staleTime: 0 });
    if (auth.user && primaryRole(auth.roles) === "customer") {
      throw redirect({ to: "/dashboard" });
    }
  },
  loader: ({ context }) => {
    void context.queryClient.ensureQueryData(publicBusinessSettingsQuery);
  },
  component: Index,
  errorComponent: (props) => <AppShell><RouteError {...props} /></AppShell>,
  notFoundComponent: () => <AppShell><RouteNotFound /></AppShell>,
});

const BENEFITS: { icon: LucideIcon; tone: string; title: string; text: string }[] = [
  { icon: Truck, tone: "bg-primary text-primary-foreground", title: "Delivery included", text: "No extra charge" },
  { icon: Wallet, tone: "bg-sun text-sun-foreground", title: "Pay at your door", text: "Cash or UPI" },
  { icon: CalendarCheck, tone: "bg-sky text-navy", title: "Next-day delivery", text: "Order before the daily cutoff" },
  { icon: FlaskConical, tone: "bg-success text-primary-foreground", title: "Lab-tested water", text: "Report open to all" },
];

const STEPS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: ShoppingBag, title: "Order in a minute", text: "Pick your jars and delivery day." },
  { icon: PackageCheck, title: "We bring it to you", text: "Straight to your doorstep in Srinagar." },
  { icon: Recycle, title: "Pay and swap", text: "Pay the driver and hand back your empty jar." },
];

type BusinessDetails = { phone: string };

function LoadedBusiness({ children }: { children: (business: BusinessDetails) => ReactNode }) {
  const { data } = useSuspenseQuery(publicBusinessSettingsQuery);
  return children({ phone: data.customer_support_phone });
}

// The support phone comes from the database. Only the parts that show it wait for it,
// so the ordering screen itself is sent to the visitor straight away.
function WithBusiness({ fallback, children }: { fallback: ReactNode; children: (business: BusinessDetails) => ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <LoadedBusiness>{children}</LoadedBusiness>
    </Suspense>
  );
}

function Index() {
  const order = useOrderTarget();
  const price = formatRupees(JAR_PRICE_PAISE);
  const { pressed, handlers } = usePressSound();

  return (
    <div className="flex min-h-svh flex-col">
      <WithBusiness fallback={<SiteHeader phone="" />}>{(b) => <SiteHeader phone={b.phone} />}</WithBusiness>
      <main className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-4 py-4 sm:px-6 sm:py-6">
          <nav
            aria-label="Water ordering"
            className="mb-4 inline-grid w-full grid-cols-2 rounded-full bg-card p-1 shadow-card sm:w-auto sm:grid-flow-col sm:grid-cols-none"
          >
            <Link
              to="/"
              aria-current="page"
              className="flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground"
            >
              <Droplets className="size-4" />
              Order water
            </Link>
            <Link
              to="/water-quality"
              className="flex h-10 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary"
            >
              <FlaskConical className="size-4" />
              Water quality
            </Link>
          </nav>

          <section
            aria-labelledby="order-heading"
            className="bg-lake shadow-float relative isolate grid overflow-hidden rounded-[2rem] text-primary-foreground md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]"
          >
            <div aria-hidden="true" className="absolute -top-24 -left-20 -z-10 size-72 rounded-full bg-sky/40 blur-3xl" />
            <div aria-hidden="true" className="absolute -right-16 -bottom-28 -z-10 size-96 rounded-full bg-primary-foreground/15" />

            <div className="flex flex-col justify-center px-6 pt-7 pb-2 sm:px-10 sm:pt-10 md:py-14 lg:px-14">
              <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary-foreground/15 px-3 py-1 text-xs font-bold tracking-wide backdrop-blur">
                <MapPin className="size-3.5" aria-hidden="true" />
                20 litre water jars · Srinagar
              </p>
              <h1
                id="order-heading"
                className="mt-4 text-4xl leading-[1.05] font-extrabold tracking-tight text-balance sm:text-5xl lg:text-6xl"
              >
                A better way to get <span className="text-sun">your water.</span>
              </h1>
              <p className="mt-4 max-w-md text-base font-medium opacity-95">
                Fresh 20 litre jars at your door. Delivery included.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-4">
                <Button
                  asChild
                  variant="sun3d"
                  className="h-14 rounded-full px-9 text-lg"
                  data-pressed={pressed ? "true" : "false"}
                  {...handlers}
                >
                  <Link to={order.to}>
                    {order.label}
                    <ArrowRight className="size-5" />
                  </Link>
                </Button>
                <p className="flex items-baseline gap-1.5">
                  <span className="font-display text-4xl leading-none font-extrabold">{price}</span>
                  <span className="text-sm font-semibold opacity-90">per jar</span>
                </p>
              </div>
            </div>

            <div className="relative flex h-64 items-end justify-center sm:h-72 md:h-full md:min-h-104">
              <div aria-hidden="true" className="absolute bottom-0 size-64 translate-y-1/3 rounded-full bg-primary-foreground/25 md:size-96" />
              <JarImage eager className="relative h-60 w-auto sm:h-68 md:h-96" />
              <p className="bg-sun-fade absolute top-4 right-5 flex size-20 rotate-6 flex-col items-center justify-center rounded-full text-center leading-none font-extrabold text-sun-foreground shadow-float md:top-10 md:right-10 md:size-24">
                <span className="font-display text-2xl md:text-3xl">{price}</span>
                <span className="mt-0.5 text-[10px] tracking-wide uppercase">per jar</span>
              </p>
            </div>
          </section>

          <ul aria-label="Why customers choose us" className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {BENEFITS.map((b) => (
              <li key={b.title} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl bg-card p-3 shadow-card sm:p-4">
                <span className={`flex size-11 items-center justify-center rounded-xl ${b.tone}`}>
                  <b.icon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm leading-tight font-bold">{b.title}</span>
                  <span className="block text-xs text-muted-foreground">{b.text}</span>
                </span>
              </li>
            ))}
          </ul>

          <section aria-labelledby="steps-heading" className="mt-8">
              <div className="bg-ice-fade rounded-3xl p-5 shadow-card sm:p-7">
                <h2 id="steps-heading" className="font-display text-xl font-bold">How it works</h2>
                <ol className="mt-4 grid gap-3 lg:grid-cols-3">
                  {STEPS.map((step, i) => (
                    <li key={step.title} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-2xl bg-card p-4 lg:grid-cols-1">
                      <span className="relative flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                        <step.icon className="size-6" aria-hidden="true" />
                        <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-sun text-[11px] font-extrabold text-sun-foreground">{i + 1}</span>
                      </span>
                      <span className="min-w-0">
                        <span className="block font-bold">{step.title}</span>
                        <span className="block text-sm text-muted-foreground">{step.text}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
          </section>

          <WithBusiness fallback={null}>{(b) => <FacilitySection phone={b.phone} />}</WithBusiness>
        </div>
      </main>
      <WithBusiness fallback={null}>{(b) => <SiteFooter phone={b.phone} />}</WithBusiness>
    </div>
  );
}
