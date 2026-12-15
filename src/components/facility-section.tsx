import { Factory, MapPin } from "lucide-react";

const FACTORY_NAME = "Aquamarine";
const FACTORY_ADDRESS = "Industrial Estate, SIDCO Phase 3, Khunmoh, Srinagar, Kashmir.";

/**
 * Trust section shown at the bottom of the homepage, immediately before the footer.
 * No facility photograph is used: the owner has not supplied a genuine one, and unrelated
 * stock factory imagery would misrepresent the plant.
 */
export function FacilitySection() {
  return (
    <section aria-labelledby="facility-heading" className="mt-6 sm:mt-8">
      <div className="bg-facility shadow-float relative overflow-hidden rounded-3xl border border-facility-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-20 size-72 rounded-full bg-water/25 blur-3xl"
        />

        <div className="relative grid gap-8 p-6 sm:p-9 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-12 lg:p-12">
          <div>
            <h2
              id="facility-heading"
              className="font-display text-lg font-bold tracking-tight text-facility-foreground sm:text-xl"
            >
              Our Manufacturing Facility
            </h2>

            <p className="mt-5 font-display text-3xl leading-[1.12] font-extrabold tracking-tight text-facility-foreground sm:text-4xl lg:text-[2.75rem]">
              <span className="text-water">15 Years</span> in the Business of Water
            </p>

            <p className="mt-4 max-w-xl text-sm leading-relaxed text-facility-muted sm:text-base">
              With 15 years of experience in the packaged drinking water industry, we understand the
              importance of quality, hygiene and reliability. Our commitment is to bring quality drinking
              water directly to your doorstep.
            </p>
          </div>

          <div className="flex flex-col justify-center rounded-2xl border border-facility-line bg-facility-card p-6 sm:p-7">
            <div className="flex items-start gap-3.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-facility-line text-water">
                <Factory className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-[0.14em] text-facility-muted uppercase">
                  Factory Name
                </p>
                <p className="mt-1 font-display text-xl font-bold text-facility-foreground">{FACTORY_NAME}</p>
              </div>
            </div>

            <div className="my-5 h-px bg-facility-line" aria-hidden="true" />

            <div className="flex items-start gap-3.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-facility-line text-water">
                <MapPin className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-[0.14em] text-facility-muted uppercase">
                  Factory Address
                </p>
                <p className="mt-1 text-sm leading-relaxed text-facility-foreground sm:text-base">
                  {FACTORY_ADDRESS}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
