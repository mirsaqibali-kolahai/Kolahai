export function JarMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="16" className="fill-primary" />
      <rect x="25" y="9" width="14" height="7" rx="2" className="fill-sun" />
      <path
        d="M22 16h20l4 8v26a5 5 0 0 1-5 5H23a5 5 0 0 1-5-5V24z"
        className="fill-primary-foreground"
      />
      <path
        d="M18 34c5-3 9 3 14 0s9-3 14 0v16a5 5 0 0 1-5 5H23a5 5 0 0 1-5-5z"
        className="fill-sky"
      />
    </svg>
  );
}

/** The brand as customers read it: "Kolahai" in navy, "Blu" in the ocean blue. */
export function BrandName({ className = "" }: { className?: string }) {
  return (
    <span className={`truncate font-display text-xl font-extrabold tracking-tight text-foreground ${className}`}>
      Kolahai <span className="text-primary">Blu</span>
    </span>
  );
}
