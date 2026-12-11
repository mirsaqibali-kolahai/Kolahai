export function JarMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" className="fill-primary" />
      <rect x="25" y="9" width="14" height="7" rx="2" className="fill-accent" />
      <path
        d="M22 16h20l4 8v26a5 5 0 0 1-5 5H23a5 5 0 0 1-5-5V24z"
        className="fill-primary-foreground"
      />
      <path
        d="M18 34c5-3 9 3 14 0s9-3 14 0v16a5 5 0 0 1-5 5H23a5 5 0 0 1-5-5z"
        className="fill-primary/50"
      />
    </svg>
  );
}
