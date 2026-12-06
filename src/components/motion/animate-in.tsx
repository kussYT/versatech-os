"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useInView } from "@/components/motion/use-in-view";
import { usePrefersReducedMotion } from "@/components/motion/use-prefers-reduced-motion";

type AnimateInProps = {
  children: ReactNode;
  className?: string;
  /** Stagger delay in ms when several siblings animate. */
  delayMs?: number;
  /** Soft slide distance in px (default 10). */
  distance?: number;
  as?: "div" | "section" | "article" | "li" | "header";
};

/**
 * Soft fade + slide when the block enters the viewport.
 * Instant final state under prefers-reduced-motion.
 */
export function AnimateIn({
  children,
  className,
  delayMs = 0,
  distance = 10,
  as: Tag = "div",
}: AnimateInProps) {
  const ref = useRef<HTMLElement | null>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const show = reduced || inView;

  const style = {
    "--vos-enter-delay": `${delayMs}ms`,
    "--vos-enter-distance": `${distance}px`,
  } as CSSProperties;

  return (
    <Tag
      ref={ref as never}
      className={cn("vos-animate-in", show && "vos-animate-in--in", className)}
      style={style}
      data-motion={show ? "in" : "out"}
    >
      {children}
    </Tag>
  );
}

type PageEnterProps = {
  children: ReactNode;
  className?: string;
};

/** Tasteful page-mount enter for main CRM routes. */
export function PageEnter({ children, className }: PageEnterProps) {
  const reduced = usePrefersReducedMotion();

  return (
    <div
      className={cn("vos-page-enter", !reduced && "vos-page-enter--run", className)}
      data-motion={reduced ? "reduced" : "enter"}
    >
      {children}
    </div>
  );
}
