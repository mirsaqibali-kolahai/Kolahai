import { Minus, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { JarImage } from "@/components/jar-image";

/** Round minus / count / plus control. Purely a display control: the caller owns the number and its limits. */
export function QuantityStepper({ value, min, max, onChange, fewer, more, testId }: { value: number; min: number; max: number; onChange: (n: number) => void; fewer: string; more: string; testId?: string }) {
  const btn =
    "flex size-9 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4";
  return (
    <div className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary p-1">
      <button type="button" aria-label={fewer} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} className={`${btn} bg-card text-primary shadow-xs hover:bg-ice`}>
        <Minus />
      </button>
      <span data-testid={testId} className="min-w-8 px-0.5 text-center font-display text-xl font-extrabold tabular-nums">{value}</span>
      <button type="button" aria-label={more} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} className={`${btn} bg-primary text-primary-foreground shadow-xs hover:bg-primary-deep`}>
        <Plus />
      </button>
    </div>
  );
}

/** One product as a shopping card: picture, name, capacity, price, then the caller's quantity and order controls. */
export function ProductCard({ name, capacity, price, priceNote, tag, note, tone = "ice", children }: { name: string; capacity: string; price: string; priceNote: string; tag?: string; note?: string; tone?: "ice" | "sun"; children?: ReactNode }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-3xl bg-card shadow-card">
      <div className={`relative flex h-44 items-end justify-center overflow-hidden ${tone === "sun" ? "bg-sun-fade" : "bg-ice-fade"}`}>
        <div aria-hidden="true" className="absolute -bottom-16 size-48 rounded-full bg-card/60" />
        <JarImage className="relative h-40 w-auto" />
        {tag ? <span className="absolute top-3 left-3 rounded-full bg-primary px-2.5 py-1 text-[11px] font-bold tracking-wide text-primary-foreground uppercase">{tag}</span> : null}
        <span className="absolute top-3 right-3 rounded-full bg-card px-2.5 py-1 text-xs font-bold text-primary shadow-xs">{capacity}</span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-display text-lg leading-tight font-bold">{name}</h3>
        {note ? <p className="mt-1 text-sm text-muted-foreground">{note}</p> : null}
        <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
          <span className="font-display text-3xl font-extrabold text-primary">{price}</span>
          <span className="text-sm font-medium text-muted-foreground">{priceNote}</span>
        </p>
        {children ? <div className="mt-auto pt-4">{children}</div> : null}
      </div>
    </article>
  );
}
