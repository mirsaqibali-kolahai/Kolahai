import { Link, createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ChevronRight, FlaskConical, Phone } from "lucide-react";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { publicBusinessSettingsQuery } from "@/lib/public-content-queries";
import { AppShell } from "@/components/app-shell";
import { LOGIN_INFO, LOGIN_PATH } from "@/components/login-screen";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { JAR_PRICE_PAISE, formatRupees } from "@/lib/pricing";
import { ROLE_HOME } from "@/lib/roles";

const description =
  "Book a 20 litre water jar in Srinagar. Delivered to your door, pay the driver by cash or UPI.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Kolahai — 20 litre water jars delivered in Srinagar" },
      { name: "description", content: description },
      { property: "og:title", content: "Kolahai — 20 litre water jars delivered in Srinagar" },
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

const LOGINS = ["customer", "driver", "admin"] as const;
const LOGIN_SUBTITLE = { customer: "Book jars & track orders", driver: "Your assigned deliveries", admin: "Manage your business" } as const;

function Index() {
  const { user, role } = useAuth();
  const { data: business } = useSuspenseQuery(publicBusinessSettingsQuery);
  const phone = business.customer_support_phone;
  return (
    <AppShell>
      <section className="bg-lake shadow-float relative overflow-hidden rounded-2xl px-5 py-5 text-primary-foreground">
        <p className="text-sm font-medium opacity-80">Srinagar, Kashmir</p>
        <h1 className="mt-2 text-3xl leading-tight font-extrabold">
          Kolahai water delivery
        </h1>
        <p className="mt-3 max-w-[32ch] opacity-90">
          20 litre jars · {formatRupees(JAR_PRICE_PAISE)} each.
          Delivered in Srinagar. Pay at your door.
        </p>
      </section>

      <Link
        to="/water-quality"
        className="mt-4 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 border-primary bg-card p-4 text-primary shadow-xs transition-colors hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
      >
        <FlaskConical className="size-6 shrink-0" />
        <span className="font-display text-sm leading-tight font-bold tracking-wide">WATER QUALITY &amp; LAB TEST REPORT</span>
        <ChevronRight className="size-5 shrink-0" />
      </Link>

      {phone ? (
        <section className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl bg-secondary p-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">Customer support</p>
            <a href={`tel:${phone}`} className="font-display text-lg font-bold text-secondary-foreground">{phone}</a>
          </div>
          <Button asChild className="h-11 rounded-full">
            <a href={`tel:${phone}`}><Phone />Call support</a>
          </Button>
        </section>
      ) : null}

      {user && role ? (
        <section className="mt-6 rounded-2xl border border-border bg-card p-5">
          <p className="text-sm">
            You're signed in as <span className="font-medium break-all">{user.email}</span>.
          </p>
          <Button asChild className="mt-4 h-11 w-full rounded-full">
            <Link to={ROLE_HOME[role]}>Open my dashboard</Link>
          </Button>
        </section>
      ) : null}

      <section className="mt-6">
        <h2 className="text-xl font-bold">Choose your login</h2>
        <ul className="mt-4 flex flex-col gap-3">
          {LOGINS.map((r) => {
            const info = LOGIN_INFO[r];
            return (
              <li key={r}>
                <Link
                  to={LOGIN_PATH[r]}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-lg border border-border bg-card p-3 shadow-xs transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
                >
                  <span
                    className={
                      r === "customer"
                        ? "flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground"
                        : "flex size-12 items-center justify-center rounded-xl bg-secondary text-primary"
                    }
                  >
                    <info.icon className="size-6" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-lg font-semibold">{info.title}</span>
                    <span className="block text-sm text-muted-foreground">{LOGIN_SUBTITLE[r]}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <footer className="mt-8 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        <p>We deliver inside Srinagar only.</p>
        <p className="mt-2 font-medium text-foreground">
          FSSAI License No. {business.fssai_license_number || "to be updated"}
        </p>
        {phone ? <p className="mt-1">Customer support: <a href={`tel:${phone}`} className="text-primary underline underline-offset-4">{phone}</a></p> : null}
      </footer>
    </AppShell>
  );
}
