import { Outfit, Space_Grotesk } from "next/font/google";
import type { ReactNode } from "react";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-wg-sans",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-wg-display",
  display: "swap",
});

/** Typo dédiée au widget : hors piles système / Inter / Roboto / Arial. */
export default function WidgetLayout({ children }: { children: ReactNode }) {
  return <div className={`${outfit.variable} ${spaceGrotesk.variable}`}>{children}</div>;
}
