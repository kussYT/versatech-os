"use client";

import { useSyncExternalStore } from "react";
import {
  getPrefersReducedMotion,
  subscribePrefersReducedMotion,
} from "@/lib/motion/prefers-reduced-motion";

function subscribe(onStoreChange: () => void) {
  return subscribePrefersReducedMotion(() => onStoreChange());
}

function getServerSnapshot() {
  return false;
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getPrefersReducedMotion, getServerSnapshot);
}
