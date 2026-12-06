"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useInView } from "@/components/motion/use-in-view";
import { usePrefersReducedMotion } from "@/components/motion/use-prefers-reduced-motion";

type GrowBarsProps = {
  children: ReactNode;
  className?: string;
  /** Vertical (height) or horizontal (width) growth. */
  axis?: "y" | "x";
};

/**
 * Marks a chart/list container so child `.vos-bar-grow` nodes animate when
 * the section enters the viewport. Stagger via `--vos-bar-index` on children.
 */
export function GrowBars({ children, className, axis = "y" }: GrowBarsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const active = reduced || inView;

  return (
    <div
      ref={ref}
      className={cn(
        "vos-grow-bars",
        axis === "x" ? "vos-grow-bars--x" : "vos-grow-bars--y",
        active && "vos-grow-bars--in",
        className,
      )}
      data-motion={active ? "in" : "out"}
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
