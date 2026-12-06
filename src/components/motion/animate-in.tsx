"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { usePrefersReducedMotion } from "@/components/motion/use-prefers-reduced-motion";

/** Stagger between route groups (ms). Total with 190ms enter ≤ ~286ms for index 0..3. */
export const MOTION_STAGGER_MS = 32;
/** Max content groups after the title (brief: titre + ≤3 groupes). */
export const MOTION_MAX_GROUP_INDEX = 3;

type MotionGroupProps = {
  children: ReactNode;
  className?: string;
  /** 0 = title, then 1..3 content groups. Clamped to MOTION_MAX_GROUP_INDEX. */
  index?: number;
  id?: string;
  as?: "div" | "section" | "article" | "header" | "nav";
};

/**
 * One route-enter group: opacity 0.64→1, translateY 9→0, 190ms, stagger 32ms.
 * Runs once on mount — not on filter, details open, or data refresh.
 */
export function MotionGroup({
  children,
  className,
  index = 0,
  id,
  as: Tag = "div",
}: MotionGroupProps) {
  const reduced = usePrefersReducedMotion();
  const [run, setRun] = useState(reduced);
  const group = Math.min(Math.max(index, 0), MOTION_MAX_GROUP_INDEX);

  useEffect(() => {
    if (reduced) {
      setRun(true);
      return;
    }
    const frame = requestAnimationFrame(() => setRun(true));
    return () => cancelAnimationFrame(frame);
  }, [reduced]);

  const style = {
    "--vos-enter-delay": `${group * MOTION_STAGGER_MS}ms`,
    "--vos-enter-distance": "9px",
  } as CSSProperties;

  return (
    <Tag
      id={id}
      className={cn("vos-motion-group", run && "vos-motion-group--in", className)}
      style={style}
      data-motion={run ? "in" : "out"}
      data-motion-index={group}
    >
      {children}
    </Tag>
  );
}

/** @deprecated Prefer MotionGroup for route enter; kept for rare scroll reveals. */
type AnimateInProps = {
  children: ReactNode;
  className?: string;
  delayMs?: number;
  distance?: number;
  as?: "div" | "section" | "article" | "li" | "header";
};

export function AnimateIn({
  children,
  className,
  delayMs = 0,
  as: Tag = "div",
}: AnimateInProps) {
  const index = Math.min(Math.floor(delayMs / MOTION_STAGGER_MS), MOTION_MAX_GROUP_INDEX);
  return (
    <MotionGroup index={index} className={className} as={Tag === "li" ? "div" : Tag}>
      {children}
    </MotionGroup>
  );
}

type PageEnterProps = {
  children: ReactNode;
  className?: string;
};

/**
 * Page shell for CRM routes. Does not fade the whole screen (nav/fond stay).
 * Wrap title + ≤3 blocks with MotionGroup.
 */
export function PageEnter({ children, className }: PageEnterProps) {
  return (
    <div className={cn("vos-page-enter", className)} data-motion="shell">
      {children}
    </div>
  );
}
