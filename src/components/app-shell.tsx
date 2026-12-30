import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Droplets, Home, LogOut, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { BrandName, JarMark } from "@/components/brand";
import { CookieSettingsLink } from "@/components/meta-pixel";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_HOME } from "@/lib/roles";

const tabClass =
  "group flex min-w-0 flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-semibold text-muted-foreground data-[status=active]:text-primary";
const tabIcon =
  "flex h-8 w-14 items-center justify-center rounded-full transition-colors group-data-[status=active]:bg-secondary [&_svg]:size-5";
const topLink =
  "flex h-9 items-center gap-2 rounded-full px-3.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary data-[status=active]:bg-secondary data-[status=active]:text-primary [&_svg]:size-4";

const CUSTOMER_NAV = [
  { to: "/dashboard", label: "Home", icon: Home },
  { to: "/order", label: "Book", icon: Droplets },
  { to: "/orders", label: "My orders", icon: ClipboardList },
  { to: "/addresses", label: "Addresses", icon: MapPin },
] as const;

const ROLE_LABEL = { admin: "Admin", driver: "Driver", customer: null } as const;

export function AppShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { user, isLoading, role } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const label = role ? ROLE_LABEL[role] : null;

  async function handleSignOut() {
    await queryClient.cancelQueries();
    try { sessionStorage.removeItem("kolahai.checkout-draft"); } catch { /* Storage is optional. */ }
    await supabase.auth.signOut();
    // Drop the signed-in account's data, then re-read auth so a page that stays mounted shows the signed-out state.
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
    await queryClient.resetQueries({ queryKey: ["auth"] });
    await navigate({ to: "/", replace: true });
  }

  // Customers get a wide shopping layout; staff screens keep their compact single column.
  const customer = role === "customer";
  const width = customer || wide ? "max-w-5xl" : "max-w-lg";

  return (
    <div className="flex min-h-svh w-full flex-col">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-card/90 backdrop-blur">
        <div className={`mx-auto grid w-full ${width} grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 sm:px-6`}>
          <Link to={role ? ROLE_HOME[role] : "/"} className="flex min-w-0 items-center gap-2.5">
            <JarMark className="size-9 shrink-0" />
            <BrandName />
            {label ? (
              <span className="shrink-0 rounded-full bg-sun px-2.5 py-0.5 text-xs font-bold text-sun-foreground">
                {label}
              </span>
            ) : null}
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            {customer ? (
              <nav aria-label="Main menu" className="mr-2 hidden items-center gap-1 md:flex">
                {CUSTOMER_NAV.map((item) => (
                  <Link key={item.to} to={item.to} className={topLink}>
                    <item.icon />
                    {item.label}
                  </Link>
                ))}
              </nav>
            ) : null}
            {isLoading ? null : user ? (
              <Button variant="ghost" size="sm" className="rounded-full text-muted-foreground" onClick={handleSignOut}>
                <LogOut />
                Sign out
              </Button>
            ) : (
              <Button asChild size="sm" variant="secondary" className="rounded-full">
                <Link to="/">
                  <Home />
                  Home
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>
      <main className={`mx-auto w-full ${width} flex-1 px-4 pt-3 sm:px-6 ${customer ? "pb-28 md:pb-14" : "pb-10"}`}>
        {children}
        <p className="mt-8 text-center text-xs text-muted-foreground"><CookieSettingsLink /></p>
      </main>
      {customer ? (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-20 flex border-t border-border/70 bg-card/95 px-2 pb-[env(safe-area-inset-bottom)] shadow-float backdrop-blur md:hidden"
        >
          {CUSTOMER_NAV.map((item) => (
            <Link key={item.to} to={item.to} className={tabClass}>
              <span className={tabIcon}>
                <item.icon />
              </span>
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
