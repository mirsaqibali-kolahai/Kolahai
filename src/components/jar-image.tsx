import jar from "@/assets/kolahai-blu-jar-20l.webp.asset.json";

/** The 20 litre jar cut-out. `eager` is only for the first image a visitor sees on a page. */
export function JarImage({ className = "", eager = false }: { className?: string; eager?: boolean }) {
  return (
    <img
      src={jar.url}
      alt="Kolahai Blu 20 litre water jar"
      width={484}
      height={900}
      {...(eager ? { fetchPriority: "high" as const } : { loading: "lazy" as const })}
      className={`object-contain drop-shadow-xl ${className}`}
    />
  );
}
