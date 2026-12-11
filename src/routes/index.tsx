import { Link, createFileRoute } from "@tanstack/react-router";
import { Banknote, MapPin, Truck } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { JAR_PRICE_PAISE, formatRupees } from "@/lib/pricing";

const description =
  "Book a 20 litre water jar in Srinagar. Delivered to your door, pay the driver by cash or UPI.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Jhelum Jal — 20 litre water jars delivered in Srinagar" },
      { name: "description", content: description },
      { property: "og:title", content: "Jhelum Jal — 20 litre water jars delivered in Srinagar" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const steps = [
  { icon: MapPin, title: "Share your location", text: "Tell us how many jars and where in Srinagar." },
  { icon: Truck, title: "A driver heads your way", text: "Your order joins the driver's route right away." },
  { icon: Banknote, title: "Pay at the door", text: "Cash or UPI to the driver when the jar arrives." },
];

function Index() {
  const price = formatRupees(JAR_PRICE_PAISE);
  return (
    <AppShell>
      <section className="bg-lake shadow-float relative overflow-hidden rounded-3xl px-6 pt-8 pb-7 text-primary-foreground">
        <p className="text-sm font-medium opacity-80">Srinagar, Kashmir</p>
        <h1 className="mt-2 text-4xl leading-[1.05] font-extrabold">
          Clean drinking water, at your door.
        </h1>
        <p className="mt-3 max-w-[30ch] opacity-90">
          Book a 20 litre jar in a minute. We bring it to you anywhere in Srinagar.
        </p>
        <div className="mt-6 flex items-end justify-between gap-4">
          <div>
            <p className="font-display text-5xl font-extrabold">{price}</p>
            <p className="text-sm opacity-80">per 20 L jar, delivery included</p>
          </div>
          <Button
            asChild
            size="lg"
            className="h-12 rounded-full bg-accent px-6 text-base font-semibold text-accent-foreground hover:bg-accent/90"
          >
            <Link to="/order">Book a jar</Link>
          </Button>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-bold">How it works</h2>
        <ol className="mt-4 flex flex-col gap-3">
          {steps.map((s, i) => (
            <li
              key={s.title}
              className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 rounded-2xl border border-border bg-card p-4"
            >
              <span className="flex size-11 items-center justify-center rounded-xl bg-secondary text-primary">
                <s.icon className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="font-display font-semibold">
                  {i + 1}. {s.title}
                </p>
                <p className="text-sm text-muted-foreground">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <p className="mt-8 text-center text-sm text-muted-foreground">
        We deliver inside Srinagar only.
      </p>
    </AppShell>
  );
}
