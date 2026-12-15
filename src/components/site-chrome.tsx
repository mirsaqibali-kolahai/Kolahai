import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { FlaskConical, MapPin, Phone } from "lucide-react";
import { JarMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_HOME } from "@/lib/roles";

/** Where the main "order" button leads: sign-in for visitors, booking for customers, own area for staff. */
export function useOrderTarget() {
  const { role } = useAuth();
  if (role === "customer") return { to: "/order", label: "Order Water Now" } as const;
  if (role) return { to: ROLE_HOME[role], label: "Open my dashboard" } as const;
  return { to: "/auth", label: "Order Water Now" } as const;
}

export function SiteHeader({ phone }: { phone: string }) {
  const { user, isLoading, role } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const order = useOrderTarget();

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
      <div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-8">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            <JarMark className="size-9 shrink-0" />
            <span className="truncate font-display text-xl font-bold tracking-tight text-primary">Kolahai</span>
          </Link>
          <nav aria-label="Site" className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex">
            <Link to="/water-quality" className="transition-colors hover:text-primary">Lab report</Link>
            {phone ? (
              <a href={`tel:${phone}`} className="flex items-center gap-1.5 transition-colors hover:text-primary">
                <Phone className="size-4" />
                {phone}
              </a>
            ) : null}
          </nav>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {isLoading ? null : user && role ? (
            <>
              <Button variant="ghost" size="sm" className="h-10" onClick={handleSignOut}>Sign out</Button>
              <Button asChild className="h-10 rounded-full px-4 sm:px-5">
                <Link to={ROLE_HOME[role]}>My dashboard</Link>
              </Button>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" className="h-10 px-3">
                <Link to="/auth">Login</Link>
              </Button>
              <Button asChild className="h-10 rounded-full px-4 sm:px-5">
                <Link to={order.to}>Order<span className="hidden sm:inline">&nbsp;Water Now</span></Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

const footerLink = "text-primary-foreground/75 transition-colors hover:text-primary-foreground";

export function SiteFooter({ phone, fssai }: { phone: string; fssai: string }) {
  return (
    <footer className="bg-primary-deep text-primary-foreground">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5">
            <JarMark className="size-9" />
            <span className="font-display text-xl font-bold">Kolahai</span>
          </div>
          <p className="mt-4 max-w-xs text-sm text-primary-foreground/75">
            Premium 20-litre drinking water jars, delivered to homes and businesses across Srinagar.
          </p>
        </div>
        <div className="text-sm">
          <h2 className="font-display text-sm font-semibold tracking-wide uppercase">Contact</h2>
          <ul className="mt-4 flex flex-col gap-3">
            {phone ? (
              <li>
                <a href={`tel:${phone}`} className={`${footerLink} flex items-center gap-2`}>
                  <Phone className="size-4 shrink-0" />
                  {phone}
                </a>
              </li>
            ) : null}
            <li className="flex items-start gap-2 text-primary-foreground/75">
              <MapPin className="mt-0.5 size-4 shrink-0" />
              Service area: Srinagar, Kashmir only
            </li>
          </ul>
        </div>
        <div className="text-sm">
          <h2 className="font-display text-sm font-semibold tracking-wide uppercase">Quality</h2>
          <ul className="mt-4 flex flex-col gap-3">
            <li>
              <Link to="/water-quality" className={`${footerLink} flex items-center gap-2`}>
                <FlaskConical className="size-4 shrink-0" />
                Water quality &amp; lab report
              </Link>
            </li>
            <li className="text-primary-foreground/75">FSSAI License No. {fssai || "to be updated"}</li>
          </ul>
        </div>
        <div className="text-sm">
          <h2 className="font-display text-sm font-semibold tracking-wide uppercase">Account</h2>
          <ul className="mt-4 flex flex-col gap-3">
            <li><Link to="/auth" className={footerLink}>Customer login</Link></li>
            <li><Link to="/auth" className={footerLink}>Create an account</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-primary-foreground/15">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-5 text-xs text-primary-foreground/60 sm:px-6">
          <p>© {new Date().getFullYear()} Kolahai. Pay the driver at your door by cash or UPI.</p>
          <Link to="/staff" className="underline-offset-4 hover:text-primary-foreground hover:underline">Staff login</Link>
        </div>
      </div>
    </footer>
  );
}
