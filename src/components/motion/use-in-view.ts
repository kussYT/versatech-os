"use client";

import { useEffect, useState, type RefObject } from "react";

type UseInViewOptions = {
  /** Re-fire when the node leaves and re-enters the viewport. Default true. */
  retrigger?: boolean;
  rootMargin?: string;
  threshold?: number | number[];
};

/**
 * True while the element intersects the viewport. When `retrigger` is true
 * (default), leaving fully resets so the next enter can re-run enter animations.
 */
export function useInView<T extends Element>(
  ref: RefObject<T | null>,
  { retrigger = true, rootMargin = "0px 0px -8% 0px", threshold = 0.2 }: UseInViewOptions = {},
): boolean {
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) {
          return;
        }
        if (entry.isIntersecting) {
          setInView(true);
          return;
        }
        if (retrigger) {
          setInView(false);
        }
      },
      { rootMargin, threshold },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, retrigger, rootMargin, threshold]);

  return inView;
}
