"use client";

import { cn } from "@/lib/cn";

type CountUpProps = {
  value: string;
  className?: string;
  /** Ignored — brief forbids 0→X counters. */
  durationMs?: number;
};

/**
 * Affiche la valeur telle quelle (pas d’animation 0→X — contrat motion refonte UX).
 */
export function CountUp({ value, className }: CountUpProps) {
  return (
    <span className={cn("tabular-nums", className)} suppressHydrationWarning>
      {value}
    </span>
  );
}
