import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Friendly placeholder for a list with nothing in it yet. */
export function EmptyState({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="bg-ice-fade flex flex-col items-center rounded-3xl px-6 py-10 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-card text-primary shadow-card">
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <p className="mt-4 font-display text-lg font-bold">{title}</p>
      {text ? <p className="mt-1 max-w-xs text-sm text-muted-foreground">{text}</p> : null}
      {children ? <div className="mt-5">{children}</div> : null}
    </div>
  );
}
