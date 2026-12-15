import { Link, createFileRoute } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { LOGIN_INFO, LOGIN_PATH } from "@/components/login-screen";

const title = "Staff login — Kolahai";
const description = "Sign-in for Kolahai drivers and the business owner.";
const STAFF = ["driver", "admin"] as const;
const SUBTITLE = { driver: "Your assigned deliveries", admin: "Manage your business" } as const;

export const Route = createFileRoute("/staff")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StaffPage,
});

function StaffPage() {
  return (
    <AppShell>
      <section className="pt-6">
        <p className="text-sm font-semibold tracking-wide text-primary uppercase">Kolahai · Staff</p>
        <h1 className="mt-1 text-3xl font-bold">Staff login</h1>
        <p className="mt-2 text-muted-foreground">For Kolahai drivers and the business owner only.</p>
        <ul className="mt-6 flex flex-col gap-3">
          {STAFF.map((r) => {
            const info = LOGIN_INFO[r];
            return (
              <li key={r}>
                <Link
                  to={LOGIN_PATH[r]}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
                >
                  <span className="flex size-12 items-center justify-center rounded-xl bg-secondary text-primary">
                    <info.icon className="size-6" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-lg font-semibold">{info.title}</span>
                    <span className="block text-sm text-muted-foreground">{SUBTITLE[r]}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="mt-8 text-sm text-muted-foreground">
          Here to order water?{" "}
          <Link to="/auth" className="font-medium text-primary underline underline-offset-4">Customer login</Link>
        </p>
      </section>
    </AppShell>
  );
}
