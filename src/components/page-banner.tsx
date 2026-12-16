import type { LucideIcon } from "lucide-react";
import { JarImage } from "@/components/jar-image";

/** Blue gradient page heading used on sign-in, profile, address and report screens. Holds the page's h1. */
export function PageBanner({ icon: Icon, eyebrow, title, text, jar = false }: { icon: LucideIcon; eyebrow?: string; title: string; text?: string; jar?: boolean }) {
  return (
    <section className="bg-lake shadow-float relative isolate grid grid-cols-[minmax(0,1fr)_auto] items-end overflow-hidden rounded-[2rem] text-primary-foreground">
      <div aria-hidden="true" className="absolute -top-20 -left-16 -z-10 size-56 rounded-full bg-sky/40 blur-3xl" />
      <div aria-hidden="true" className="absolute -right-12 -bottom-24 -z-10 size-56 rounded-full bg-primary-foreground/15" />
      <div className="min-w-0 px-5 py-6 sm:px-8 sm:py-7">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-primary-foreground/20">
          <Icon className="size-6" aria-hidden="true" />
        </span>
        {eyebrow ? <p className="mt-4 text-xs font-bold tracking-wider uppercase opacity-90">{eyebrow}</p> : null}
        <h1 className={`${eyebrow ? "mt-1" : "mt-4"} text-3xl leading-tight font-extrabold`}>{title}</h1>
        {text ? <p className="mt-1.5 text-sm font-medium opacity-95">{text}</p> : null}
      </div>
      {jar ? <JarImage eager className="mr-3 h-32 w-auto sm:mr-8 sm:h-40" /> : null}
    </section>
  );
}
