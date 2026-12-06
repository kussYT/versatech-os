"use client";

import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { clearPointerSpot, setPointerSpot } from "@/lib/pointer-spot";

type PremiumCardProps = HTMLAttributes<HTMLElement>;

export function PremiumCard({
  className,
  onPointerMove,
  onPointerLeave,
  children,
  ...props
}: PremiumCardProps) {
  return (
    <section
      className={cn(
        "glass-card vos-hover-lift",
        className,
      )}
      onPointerMove={(event) => {
        setPointerSpot(event);
        onPointerMove?.(event);
      }}
      onPointerLeave={(event) => {
        clearPointerSpot(event);
        onPointerLeave?.(event);
      }}
      {...props}
    >
      {children}
    </section>
  );
}
