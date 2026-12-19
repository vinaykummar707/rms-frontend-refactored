import type { ReactNode } from "react";

export function RouteLedBezel({ children, framed = true }: { children: ReactNode; framed?: boolean }) {
  const bezel = (
    <div className="flex max-w-full items-center justify-center overflow-hidden rounded-lg border border-border/60 bg-black p-2 shadow-inner">
      {children}
    </div>
  );

  if (!framed) return bezel;

  return (
    <div className="flex w-fit max-w-full flex-col items-center rounded-2xl border border-brand-border/60 bg-card p-3 shadow-elevated ring-1 ring-border/50">
      {bezel}
    </div>
  );
}
