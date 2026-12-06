"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import {
  easeOutCubic,
  formatAnimatedValue,
  parseDisplayValue,
  type ParsedDisplay,
} from "@/lib/motion/parse-display-value";
import { useInView } from "@/components/motion/use-in-view";
import { usePrefersReducedMotion } from "@/components/motion/use-prefers-reduced-motion";

type CountUpProps = {
  value: string;
  className?: string;
  /** Animation length in ms. Ignored when reduced motion is on. */
  durationMs?: number;
};

function initialDisplay(parsed: ParsedDisplay): string {
  if (parsed.kind === "static") {
    return parsed.text;
  }
  return formatAnimatedValue(parsed, 0);
}

export function CountUp({ value, className, durationMs = 900 }: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const parsed = parseDisplayValue(value);
  const [display, setDisplay] = useState(() => initialDisplay(parsed));

  useEffect(() => {
    const next = parseDisplayValue(value);
    let frame = 0;

    const paint = (progress: number) => {
      if (next.kind === "static") {
        setDisplay(next.text);
        return;
      }
      setDisplay(formatAnimatedValue(next, progress));
    };

    if (next.kind === "static") {
      frame = requestAnimationFrame(() => paint(1));
      return () => cancelAnimationFrame(frame);
    }

    if (reduced) {
      frame = requestAnimationFrame(() => paint(1));
      return () => cancelAnimationFrame(frame);
    }

    if (!inView) {
      frame = requestAnimationFrame(() => paint(0));
      return () => cancelAnimationFrame(frame);
    }

    const start = performance.now();
    const tick = (now: number) => {
      const progress = easeOutCubic((now - start) / durationMs);
      paint(progress);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, inView, reduced, durationMs]);

  return (
    <span ref={ref} className={cn("tabular-nums", className)} suppressHydrationWarning>
      {display}
    </span>
  );
}
