import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Droplets, Home, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { JarMark } from "@/components/brand";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_HOME } from "@/lib/roles";

const tabClass =
  "flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium text-muted-foreground data-[status=active]:text-primary";

const ROLE_LABEL = { admin: "Admin", driver: "Driver", customer: null } as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { user, isLoading, role } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const label = role ? ROLE_LABEL[role] : null;

  async function handleSignOut() {
    await queryClient.cancelQueries();
    await supabase.auth.signOut();
    // Drop the signed-in account's data, then re-read auth so a page that stays mounted shows the signed-out state.
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
    await queryClient.resetQueries({ queryKey: ["auth"] });
    await navigate({ to: "/", replace: true });
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col bg-background">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
        <Link to={role ? ROLE_HOME[role] : "/"} className="flex min-w-0 items-center gap-2">
          <JarMark className="size-9 shrink-0" />
          <span className="truncate font-display text-xl font-bold tracking-tight">Kolahai</span>
          {label ? (
            <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-secondary-foreground">
              {label}
            </span>
          ) : null}
        </Link>
        {isLoading ? null : user ? (
          <Button variant="ghost" size="sm" onClick={handleSignOut}>
            Sign out
          </Button>
        ) : (
          <Button asChild size="sm" variant="outline">
            <Link to="/">Home</Link>
          </Button>
        )}
      </header>
      <main className={role === "customer" ? "flex-1 px-4 pb-28" : "flex-1 px-4 pb-10"}>{children}</main>
      {role === "customer" ? (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-lg border-t border-border bg-card/95 px-2 backdrop-blur"
        >
          <Link to="/dashboard" className={tabClass}>
            <Home className="size-5" />
            Home
          </Link>
          <Link to="/order" className={tabClass}>
            <Droplets className="size-5" />
            Book
          </Link>
          <Link to="/orders" className={tabClass}>
            <ClipboardList className="size-5" />
            My orders
          </Link>
          <Link to="/addresses" className={tabClass}>
            <MapPin className="size-5" />
            Addresses
          </Link>
        </nav>
      ) : null}
    </div>
  );
}
