import { CookieSettingsLink } from "@/components/meta-pixel";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Facebook, Instagram, LogOut, Phone } from "lucide-react";
import { BrandName, JarMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_HOME } from "@/lib/roles";

/** Where the main order action leads: booking for visitors and customers, own area for staff. */
export function useOrderTarget() {
  const { role } = useAuth();
  if (role === "customer") return { to: "/order", label: "Order Now" } as const;
  if (role) return { to: ROLE_HOME[role], label: "Open my dashboard" } as const;
  return { to: "/order", label: "Order Now" } as const;
}

export function SiteHeader({ phone }: { phone: string }) {
  const { user, isLoading, role } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function handleSignOut() {
    await queryClient.cancelQueries();
    try { sessionStorage.removeItem("kolahai.checkout-draft"); } catch { /* Storage is optional. */ }
    await supabase.auth.signOut();
    // Drop the signed-in account's data, then re-read auth so a page that stays mounted shows the signed-out state.
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
    await queryClient.resetQueries({ queryKey: ["auth"] });
    await navigate({ to: "/", replace: true });
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-card/90 backdrop-blur">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 sm:px-6">
        <Link to="/" className="flex min-w-0 items-center gap-2.5">
          <JarMark className="size-9 shrink-0" />
          <BrandName />
        </Link>

        <div className="flex max-w-44 shrink-0 flex-wrap items-center justify-end gap-1 sm:max-w-none sm:gap-2">
          <Button asChild variant="secondary" className="h-9 rounded-full px-3 text-primary sm:px-4">
            <Link to="/business" aria-label="Business ordering">
              <span className="hidden sm:inline">Business ordering</span>
              <span className="sm:hidden">Business</span>
            </Link>
          </Button>
          {phone ? (
            <Button asChild variant="secondary" size="icon" className="size-9 rounded-full text-primary">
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
              <Button asChild className="h-9 rounded-full px-4">
                <Link to={ROLE_HOME[role]}>
                  <span className="hidden sm:inline">My dashboard</span>
                  <span className="sm:hidden">Dashboard</span>
                </Link>
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </header>
  );
}

const footerLink =
  "inline-flex h-10 items-center rounded-full bg-secondary px-4 font-semibold text-secondary-foreground transition-colors hover:bg-primary hover:text-primary-foreground";
const socialLink =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-full transition-transform motion-safe:hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

export function SiteFooter() {
  return (
    <footer className="mt-4 border-t border-border/60 bg-card">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:justify-between sm:px-6">
        <div className="flex items-center gap-2.5">
          <JarMark className="size-8 shrink-0" />
          <p>Srinagar, Kashmir</p>
        </div>
        <nav aria-label="Social media and staff login" className="flex items-center gap-2">
          <a
            href="https://www.facebook.com/share/1F4sjDuq1F/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Connect with Kolahai Blu on Facebook (opens in a new tab)"
            title="Facebook"
            className={`${socialLink} social-facebook`}
          >
            <Facebook className="size-5" aria-hidden="true" />
          </a>
          <a
            href="https://www.instagram.com/kolahaiblu?knvt=MWplb3lsMTNyMjF5cw=="
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Connect with Kolahai Blu on Instagram (opens in a new tab)"
            title="Instagram"
            className={`${socialLink} social-instagram`}
          >
            <Instagram className="size-5" aria-hidden="true" />
          </a>
          <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
          <Link to="/driver-login" className={footerLink}>Driver login</Link>
          <Link to="/admin-login" className={footerLink}>Admin login</Link>
        </nav>
      </div>
      <div className="mx-auto flex w-full max-w-6xl items-center justify-center gap-4 border-t border-border/60 px-4 py-3 text-center text-xs text-muted-foreground sm:px-6">
        <span>Kolahai® is a registered trademark</span>
        <Link to="/privacy" className="underline underline-offset-4">Privacy</Link>
        <CookieSettingsLink />
      </div>
    </footer>
  );
}
