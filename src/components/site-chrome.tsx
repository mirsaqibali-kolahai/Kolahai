import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Phone } from "lucide-react";
import { JarMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_HOME } from "@/lib/roles";

/** Where the main order action leads: sign-in for visitors, booking for customers, own area for staff. */
export function useOrderTarget() {
  const { role } = useAuth();
  if (role === "customer") return { to: "/order", label: "Order Now" } as const;
  if (role) return { to: ROLE_HOME[role], label: "Open my dashboard" } as const;
  return { to: "/auth", label: "Order Now" } as const;
}

export function SiteHeader({ phone }: { phone: string }) {
  const { user, isLoading, role } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function handleSignOut() {
    await queryClient.cancelQueries();
    await supabase.auth.signOut();
    // Drop the signed-in account's data, then re-read auth so a page that stays mounted shows the signed-out state.
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
    await queryClient.resetQueries({ queryKey: ["auth"] });
    await navigate({ to: "/", replace: true });
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background/90 backdrop-blur">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:px-6">
        <Link to="/" className="flex min-w-0 items-center gap-2.5">
          <JarMark className="size-9 shrink-0" />
          <span className="truncate font-display text-xl font-bold tracking-tight text-primary">Kolahai</span>
        </Link>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {phone ? (
            <Button asChild variant="ghost" size="icon" className="size-9 rounded-full text-muted-foreground">
              <a href={`tel:${phone}`} aria-label={`Call customer support at ${phone}`}>
                <Phone className="size-4" />
              </a>
            </Button>
          ) : null}
          {isLoading ? null : user && role ? (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="size-9 rounded-full text-muted-foreground"
                onClick={handleSignOut}
                aria-label="Sign out"
              >
                <LogOut className="size-4" />
              </Button>
              <Button asChild variant="secondary" className="h-9 rounded-lg px-3 sm:px-4">
                <Link to={ROLE_HOME[role]}>
                  <span className="hidden sm:inline">My dashboard</span>
                  <span className="sm:hidden">Dashboard</span>
                </Link>
              </Button>
            </>
          ) : (
            <Button asChild variant="ghost" className="h-9 rounded-lg px-3">
              <Link to="/auth">Login</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}

const footerLink = "inline-flex items-center gap-1.5 transition-colors hover:text-primary";

export function SiteFooter({ phone, fssai }: { phone: string; fssai: string }) {
  return (
    <footer className="border-t border-border bg-card/70">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p>FSSAI License No. {fssai || "to be updated"}</p>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <p>Srinagar, Kashmir</p>
        </div>
        <nav aria-label="Support and account" className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {phone ? (
            <a href={`tel:${phone}`} className={footerLink}>
              <Phone className="size-3.5" />
              Support
            </a>
          ) : null}
          <Link to="/auth" className={footerLink}>Customer login</Link>
          <Link to="/staff" className={footerLink}>Staff access</Link>
        </nav>
      </div>
    </footer>
  );
}
