import { Link, createFileRoute } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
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
  component: Index,
});

const LOGINS = ["customer", "driver", "admin"] as const;
const LOGIN_SUBTITLE = { customer: "Book jars & track orders", driver: "Your assigned deliveries", admin: "Manage your business" } as const;

function Index() {
  const { user, role } = useAuth();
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

      <p className="mt-8 text-center text-sm text-muted-foreground">
        We deliver inside Srinagar only.
      </p>
    </AppShell>
  );
}
