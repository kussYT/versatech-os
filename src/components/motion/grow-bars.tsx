"use client";

import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";

type GrowBarsProps = {
  children: ReactNode;
  className?: string;
  /** Vertical (height) or horizontal (width) growth. */
  axis?: "y" | "x";
};

/**
 * Conteneur de barres analytiques — état final immédiat (pas d’anim 0→plein,
 * pas de rejouage au filtre). Conservé pour la structure CSS des BarList.
 */
export function GrowBars({ children, className, axis = "y" }: GrowBarsProps) {
  return (
    <div
      className={cn(
        "vos-grow-bars vos-grow-bars--in",
        axis === "x" ? "vos-grow-bars--x" : "vos-grow-bars--y",
        className,
      )}
      data-motion="static"
    >
      {children}
    </div>
  );
}

type GrowBarStyle = CSSProperties & {
  "--vos-bar-index"?: string | number;
};

export function barGrowStyle(index: number): GrowBarStyle {
  return { "--vos-bar-index": index };
}
