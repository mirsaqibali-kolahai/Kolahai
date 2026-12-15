import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, Droplets, FlaskConical } from "lucide-react";
import heroImage from "@/assets/hero-water-jar-doorstep.jpg";
import { AppShell } from "@/components/app-shell";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { FacilitySection } from "@/components/facility-section";
import { SiteFooter, SiteHeader, useOrderTarget } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";
import { authQueryOptions } from "@/hooks/use-auth";
import { JAR_PRICE_PAISE, formatRupees } from "@/lib/pricing";
import { publicBusinessSettingsQuery } from "@/lib/public-content-queries";
import { primaryRole } from "@/lib/roles";
import { supabase } from "@/integrations/supabase/client";

const title = "Kolahai — Water, delivered.";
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

function Index() {
  const { data: business } = useSuspenseQuery(publicBusinessSettingsQuery);
  const phone = business.customer_support_phone;
  const fssai = business.fssai_license_number;
  const order = useOrderTarget();
  const price = formatRupees(JAR_PRICE_PAISE);

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <SiteHeader phone={phone} />
      <main className="flex-1">
        <div className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 sm:py-7 lg:py-10">
          <nav
            aria-label="Water ordering"
            className="mb-5 inline-grid w-full grid-cols-2 rounded-xl bg-secondary p-1 sm:mb-6 sm:w-auto sm:grid-flow-col sm:grid-cols-none"
          >
            <Link
              to="/"
              aria-current="page"
              className="flex h-10 items-center justify-center gap-2 rounded-lg bg-card px-4 text-sm font-semibold text-primary shadow-xs"
            >
              <Droplets className="size-4" />
              Order water
            </Link>
            <Link
              to="/water-quality"
              className="flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
            >
              <FlaskConical className="size-4" />
              Water quality
            </Link>
          </nav>

          <section
            aria-labelledby="order-heading"
            className="shadow-float grid overflow-hidden rounded-3xl border border-border/80 bg-card md:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]"
          >
            <div className="flex flex-col justify-center p-6 sm:p-9 lg:p-12">
              <p className="text-sm font-medium text-muted-foreground">
                20 litre water jars <span className="mx-1.5 text-border" aria-hidden="true">|</span> Srinagar
              </p>
              <h1
                id="order-heading"
                className="mt-3 text-4xl leading-[1.08] font-extrabold tracking-tight text-primary sm:text-5xl"
              >
                Water, delivered.
              </h1>

              <div className="mt-7 flex items-baseline gap-2">
                <p className="font-display text-5xl leading-none font-extrabold tracking-tight text-primary">
                  {price}
                </p>
                <p className="text-sm font-medium text-muted-foreground">per jar</p>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                Delivery included. Pay at your door by cash or UPI.
              </p>

              <Button
                asChild
                className="mt-7 h-14 w-full rounded-xl px-7 text-base font-semibold sm:w-auto sm:min-w-56"
              >
                <Link to={order.to}>
                  {order.label}
                  <ArrowRight className="size-5" />
                </Link>
              </Button>
            </div>

            <div className="relative h-60 overflow-hidden bg-secondary sm:h-72 md:h-full md:min-h-110">
              <img
                src={heroImage}
                alt="A 20-litre Kolahai drinking water jar at a doorstep in Srinagar"
                width={1152}
                height={1440}
                fetchPriority="high"
                className="absolute inset-0 size-full object-cover object-[62%_72%]"
              />
            </div>
          </section>

          <FacilitySection />
        </div>
      </main>
      <SiteFooter phone={phone} fssai={fssai} />
    </div>
  );
}
