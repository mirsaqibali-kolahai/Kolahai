import { Link, createFileRoute } from "@tanstack/react-router";
import { ChevronRight, IdCard } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { LOGIN_INFO, LOGIN_PATH } from "@/components/login-screen";
import { PageBanner } from "@/components/page-banner";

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
      <section>
        <PageBanner icon={IdCard} eyebrow="Kolahai Blu · Staff" title="Staff login" text="For Kolahai Blu drivers and the business owner only." />
        <ul className="mt-4 flex flex-col gap-3">
          {STAFF.map((r) => {
            const info = LOGIN_INFO[r];
            return (
              <li key={r}>
                <Link
                  to={LOGIN_PATH[r]}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-3xl bg-card p-4 shadow-card transition-transform hover:-translate-y-0.5 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
                >
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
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
        <p className="mt-6 px-1 text-sm text-muted-foreground">
          Here to order water?{" "}
          <Link to="/auth" className="font-medium text-primary underline underline-offset-4">Customer login</Link>
        </p>
      </section>
    </AppShell>
  );
}
