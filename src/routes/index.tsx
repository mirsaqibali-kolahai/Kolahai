import { Link, createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, BadgeCheck, FlaskConical, MapPin, Phone, ShieldCheck, Truck } from "lucide-react";
import heroImage from "@/assets/hero-water-jar-doorstep.jpg";
import { AppShell } from "@/components/app-shell";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { SiteFooter, SiteHeader, useOrderTarget } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";
import { JAR_PRICE_PAISE, formatRupees } from "@/lib/pricing";
import { publicBusinessSettingsQuery } from "@/lib/public-content-queries";

const title = "Kolahai — Premium 20-litre water jars delivered in Srinagar";
const description =
  "A better way to get your water. Premium 20-litre water jars delivered to your doorstep in Srinagar. Lab tested, pay at your door.";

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
  loader: ({ context }) => {
    void context.queryClient.ensureQueryData(publicBusinessSettingsQuery);
  },
  component: Index,
  errorComponent: (props) => <AppShell><RouteError {...props} /></AppShell>,
  notFoundComponent: () => <AppShell><RouteNotFound /></AppShell>,
});

const TRUST = [
  { icon: ShieldCheck, title: "Quality Assured", text: "Sealed, hygienic jars filled at our own plant in Srinagar." },
  { icon: Truck, title: "Doorstep Delivery", text: "Brought to your door the next delivery day. No carrying, no queues." },
  { icon: FlaskConical, title: "Lab Tested", text: "Tested by an independent laboratory. Read the latest report any time." },
] as const;

const STEPS = [
  { title: "Order in a minute", text: "Choose how many jars you need and where to bring them." },
  { title: "We deliver to your door", text: "Your jars arrive on our next delivery round in Srinagar." },
  { title: "Pay at your door", text: "Pay the driver by cash or UPI when your water arrives." },
] as const;

function Index() {
  const { data: business } = useSuspenseQuery(publicBusinessSettingsQuery);
  const phone = business.customer_support_phone;
  const fssai = business.fssai_license_number;
  const order = useOrderTarget();
  const price = formatRupees(JAR_PRICE_PAISE);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader phone={phone} />
      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-8 px-4 pt-8 pb-12 sm:px-6 lg:grid-cols-2 lg:gap-14 lg:pt-14 lg:pb-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-secondary px-3.5 py-1.5 text-xs font-semibold tracking-wide text-primary uppercase">
              <MapPin className="size-3.5" />
              Srinagar, Kashmir
            </p>
            <h1 className="mt-5 text-4xl leading-[1.05] font-extrabold tracking-tight text-primary sm:text-5xl lg:text-6xl">
              A better way to get your water.
            </h1>
            <p className="mt-5 max-w-md text-lg text-muted-foreground">
              Premium 20-litre water jars delivered to your doorstep in Srinagar.
            </p>
            <div className="mt-6 flex items-end gap-3">
              <p className="font-display text-5xl leading-none font-extrabold text-primary">{price}</p>
              <p className="pb-1 text-sm leading-tight text-muted-foreground">
                per jar
                <br />
                20 litres · delivery included
              </p>
            </div>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Button asChild className="shadow-float h-14 rounded-full px-8 text-base font-semibold">
                <Link to={order.to}>
                  {order.label}
                  <ArrowRight />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="h-14 rounded-full border-primary/25 bg-card px-6 text-sm font-semibold whitespace-normal text-primary"
              >
                <Link to="/water-quality">
                  <FlaskConical />
                  View Water Quality &amp; Lab Test Report
                </Link>
              </Button>
            </div>
            <p className="mt-5 flex items-center gap-2 text-sm text-muted-foreground">
              <BadgeCheck className="size-4 shrink-0 text-water" />
              Pay at your door by cash or UPI. No advance payment.
            </p>
          </div>

          <div className="relative">
            <img
              src={heroImage}
              alt="A 20-litre Kolahai drinking water jar delivered to the doorstep of a home in Srinagar"
              width={1152}
              height={1440}
              fetchPriority="high"
              className="shadow-float aspect-[4/3] w-full rounded-3xl object-cover object-[50%_70%] sm:aspect-[16/10] lg:aspect-[4/5] lg:object-center"
            />
            <div className="absolute bottom-4 left-4 rounded-2xl bg-card/95 px-4 py-3 shadow-lg backdrop-blur">
              <p className="text-xs font-medium text-muted-foreground">20-litre jar</p>
              <p className="font-display text-2xl leading-tight font-extrabold text-primary">
                {price} <span className="text-sm font-semibold text-muted-foreground">per jar</span>
              </p>
            </div>
          </div>
        </section>

        <section aria-label="Why Kolahai" className="border-y border-border bg-card">
          <ul className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-10 sm:grid-cols-3 sm:px-6">
            {TRUST.map((item) => (
              <li key={item.title} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-secondary text-primary">
                  <item.icon className="size-6" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-primary">{item.title}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="text-3xl font-extrabold tracking-tight text-primary">How it works</h2>
          <ol className="mt-8 grid gap-5 sm:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="rounded-2xl border border-border bg-card p-6">
                <span className="font-display text-sm font-bold text-water">0{i + 1}</span>
                <h3 className="mt-2 text-lg font-bold text-primary">{step.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
          <div className="bg-lake shadow-float grid gap-8 rounded-3xl p-7 text-primary-foreground sm:p-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div className="min-w-0">
              <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">We're here to help</h2>
              <p className="mt-2 max-w-md text-primary-foreground/80">
                Questions about an order or a delivery? Talk to our customer support team.
              </p>
              <dl className="mt-6 grid gap-4 sm:grid-cols-2">
                {phone ? (
                  <div className="rounded-2xl bg-primary-foreground/10 p-4">
                    <dt className="text-xs font-medium text-primary-foreground/70">Customer support</dt>
                    <dd className="mt-1 font-display text-xl font-bold">
                      <a href={`tel:${phone}`}>{phone}</a>
                    </dd>
                  </div>
                ) : null}
                <div className="rounded-2xl bg-primary-foreground/10 p-4">
                  <dt className="text-xs font-medium text-primary-foreground/70">FSSAI License No.</dt>
                  <dd className="mt-1 font-display text-xl font-bold break-all">{fssai || "to be updated"}</dd>
                </div>
              </dl>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              {phone ? (
                <Button asChild className="h-12 rounded-full bg-primary-foreground px-7 text-base font-semibold text-primary hover:bg-primary-foreground/90">
                  <a href={`tel:${phone}`}>
                    <Phone />
                    Call support
                  </a>
                </Button>
              ) : null}
              <Button asChild variant="outline" className="h-12 rounded-full border-primary-foreground/40 bg-transparent px-7 text-base font-semibold text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground">
                <Link to={order.to}>{order.label}</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter phone={phone} fssai={fssai} />
    </div>
  );
}
