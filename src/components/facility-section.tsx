import { Link } from "@tanstack/react-router";
import { Award, BadgeCheck, Factory, FlaskConical, MapPin, Phone, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

const FACTORY_NAME = "Aquamarine";
const FACTORY_ADDRESS = ["Industrial Estate SIDCO Phase 3,", "Khunmoh, Srinagar, Kashmir."];

function Fact({ icon: Icon, tone, label, children }: { icon: LucideIcon; tone: string; label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3.5 rounded-2xl bg-facility-card p-4">
      <span className={`flex size-11 items-center justify-center rounded-xl ${tone}`}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-bold tracking-[0.14em] text-facility-muted uppercase">{label}</p>
        <div className="mt-0.5 text-sm leading-relaxed font-semibold text-facility-foreground sm:text-base">{children}</div>
      </div>
    </div>
  );
}

/**
 * Trust section shown at the bottom of the homepage, immediately before the footer.
 * No facility photograph is used: the owner has not supplied a genuine one, and unrelated
 * stock factory imagery would misrepresent the plant.
 */
export function FacilitySection({ phone, fssai }: { phone: string; fssai: string }) {
  return (
    <section aria-labelledby="facility-heading" className="mt-10 sm:mt-12">
      <div className="bg-facility shadow-float relative overflow-hidden rounded-[2rem]">
        <div aria-hidden="true" className="pointer-events-none absolute -top-28 -right-20 size-72 rounded-full bg-sky/30 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-16 size-60 rounded-full bg-sun/15 blur-3xl" />

        <div className="relative grid gap-7 p-6 sm:p-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-12 lg:p-12">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-sun px-3 py-1 text-xs font-bold text-sun-foreground">
              <Award className="size-4" aria-hidden="true" />
              Our Manufacturing Facility
            </span>
            <h2
              id="facility-heading"
              className="mt-4 font-display text-3xl leading-[1.1] font-extrabold tracking-tight text-facility-foreground sm:text-4xl"
            >
              {FACTORY_NAME} – <span className="text-sun">15 Years</span> in the Water Business
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-facility-muted sm:text-base">
              15 years in packaged drinking water — quality, hygiene and reliability, delivered to your doorstep.
            </p>
            <Link
              to="/water-quality"
              className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-facility-foreground px-5 text-sm font-bold text-primary transition-colors hover:bg-ice"
            >
              <FlaskConical className="size-4" aria-hidden="true" />
              View laboratory test report
            </Link>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Fact icon={Factory} tone="bg-sky text-navy" label="Factory name">{FACTORY_NAME}</Fact>
            <Fact icon={BadgeCheck} tone="bg-sun text-sun-foreground" label="FSSAI License No.">{fssai || "To be updated"}</Fact>
            <div className="sm:col-span-2">
              <Fact icon={MapPin} tone="bg-facility-foreground text-primary" label="Factory address">
                {FACTORY_ADDRESS.map((line) => <span key={line} className="block">{line}</span>)}
              </Fact>
            </div>
            {phone ? (
              <div className="sm:col-span-2">
                <Fact icon={Phone} tone="bg-sky text-navy" label="Customer support">
                  <a href={`tel:${phone}`} className="underline-offset-4 hover:underline">{phone}</a>
                </Fact>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
