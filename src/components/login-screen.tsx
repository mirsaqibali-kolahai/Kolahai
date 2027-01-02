import { Link, useNavigate } from "@tanstack/react-router";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Loader2, ShieldCheck, Truck, User, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { EmailLogin } from "@/components/email-login";
import { PageBanner } from "@/components/page-banner";
import { useAuth } from "@/hooks/use-auth";
import { useAccountDoor } from "@/hooks/use-account-door";
import { markDoor } from "@/lib/account-door";
import { lovable } from "@/integrations/lovable";
import { ROLE_HOME, type Role } from "@/lib/roles";

export const LOGIN_PATH = {
  customer: "/auth",
  driver: "/driver-login",
  admin: "/admin-login",
} as const;

export const LOGIN_INFO: Record<
  Role,
  { icon: LucideIcon; name: string; title: string; text: string; note: string; wrong: string }
> = {
  customer: {
    icon: User,
    name: "Customer",
    title: "Customer login",
    text: "Book 20 litre water jars and track your orders.",
    note: "Register with any valid email address, then verify your email to start booking.",
    wrong: "",
  },
  driver: {
    icon: Truck,
    name: "Driver",
    title: "Driver login",
    text: "See the deliveries assigned to you and follow your route.",
    note: "Use your admin-authorized email and password. Driver permissions cannot be self-registered.",
    wrong: "This account is not an approved driver. Ask the owner to add your email.",
  },
  admin: {
    icon: ShieldCheck,
    name: "Admin",
    title: "Admin login",
    text: "Manage orders, drivers and customers.",
    note: "Only the business owner's account opens the admin dashboard.",
    wrong: "This account is not the admin account.",
  },
};

function GoogleLogo() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" className="size-[18px]!">
      <path fill="var(--google-blue)" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="var(--google-green)" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="var(--google-yellow)" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="var(--google-red)" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

/** One sign-in screen per role. The role itself always comes from the database, never from this screen. */
export function LoginScreen({ area }: { area: Role }) {
  const { role, isLoading } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const info = LOGIN_INFO[area];
  // Customer login is for residential accounts; business accounts have their own sign-in.
  const door = useAccountDoor(area === "customer" ? "residential" : null);
  const others = (["customer", "driver", "admin"] as const).filter((r) => r !== area);

  // Signed in (now, or already): open the dashboard this account is allowed to use.
  useEffect(() => {
    if (!role || !door.ready) return;
    if (role !== area && info.wrong) toast.error(info.wrong);
    void navigate({ to: ROLE_HOME[role], replace: true });
  }, [role, door.ready, area, info.wrong, navigate]);

  async function signIn(provider: "google" | "lovable") {
    setBusy(true);
    if (area === "customer") markDoor("residential");
    const result = await lovable.auth.signInWithOAuth(provider, {
      redirect_uri: `${window.location.origin}${LOGIN_PATH[area]}`,
    });
    if (result.error) {
      setBusy(false);
      toast.error("Sign-in didn't go through. Please try again.");
    }
  }

  // Restore a saved sign-in before showing the form, so returning users never see it flash.
  if (isLoading || role) {
    return (
      <AppShell>
        <div role="status" className="flex min-h-[60svh] flex-col items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="size-6 animate-spin" aria-hidden="true" />
          <p className="text-sm">{role ? "Opening your dashboard…" : "Checking your sign-in…"}</p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-lg">
        <PageBanner icon={info.icon} eyebrow={`Kolahai Blu · ${info.name}`} title={info.title} text={info.text} jar={area === "customer"} />

        <div className="mt-4 rounded-3xl bg-card p-5 shadow-card sm:p-6">
          {door.refusal ? (
            <p role="alert" className="mb-4 rounded-xl bg-danger-soft p-3 text-sm text-destructive">
              {door.refusal}{" "}
              <Link to="/business" className="font-semibold underline underline-offset-4">Open Business sign in</Link>
            </p>
          ) : null}
          <EmailLogin area={area} />
          <p className="mt-6 flex items-center gap-3 text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
            Or continue with your existing account
          </p>
          <div className="mt-4 flex flex-col gap-3">
            <Button
              type="button"
              disabled={busy || role !== null}
              onClick={() => signIn("google")}
              variant="outline"
              className="google-signin h-11 w-full gap-[10px] px-3 text-sm font-medium shadow-none"
            >
              <GoogleLogo />
              Continue with Google
            </Button>
            {area === "admin" && <Button
              type="button"
              variant="outline"
              disabled={busy || role !== null}
              onClick={() => signIn("lovable")}
              className="h-11 w-full gap-[10px] px-3 shadow-none"
            >
              <LovableMark className="size-[18px]!" />
              Continue with Lovable
            </Button>}
          </div>
        </div>
        <p className="mt-4 rounded-2xl bg-secondary px-4 py-3 text-sm font-medium text-secondary-foreground">
          {info.note}
        </p>

        <div className="mt-6 px-1">
          <p className="text-sm text-muted-foreground">Not a {info.name.toLowerCase()}?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {others.map((r) => (
              <Button key={r} asChild variant="outline" size="sm" className="rounded-full">
                <Link to={LOGIN_PATH[r]}>{LOGIN_INFO[r].title}</Link>
              </Button>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
