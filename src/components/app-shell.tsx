import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Droplets, Home, Store, Truck } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { JarMark } from "@/components/brand";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";

const tabClass =
  "flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium text-muted-foreground data-[status=active]:text-primary";

export function AppShell({ children }: { children: ReactNode }) {
  const { user, isLoading, isOwner, canDeliver } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col bg-background">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
        <Link to="/" className="flex min-w-0 items-center gap-2">
          <JarMark className="size-9 shrink-0" />
          <span className="truncate font-display text-xl font-bold tracking-tight">Jhelum Jal</span>
        </Link>
        {isLoading ? null : user ? (
          <Button variant="ghost" size="sm" onClick={handleSignOut}>
            Sign out
          </Button>
        ) : (
          <Button asChild size="sm" variant="outline">
            <Link to="/auth">Sign in</Link>
          </Button>
        )}
      </header>
      <main className="flex-1 px-4 pb-28">{children}</main>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-lg border-t border-border bg-card/95 px-2 backdrop-blur"
      >
        <Link to="/" className={tabClass} activeOptions={{ exact: true }}>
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
        {canDeliver ? (
          <Link to="/deliveries" className={tabClass}>
            <Truck className="size-5" />
            Deliveries
          </Link>
        ) : null}
        {isOwner ? (
          <Link to="/owner" className={tabClass}>
            <Store className="size-5" />
            Owner
          </Link>
        ) : null}
      </nav>
    </div>
  );
}
