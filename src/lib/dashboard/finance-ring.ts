import { tryParseMoneyToCents } from "@/lib/money";

export type FinanceRingSnapshot = {
  collectedLabel: string;
  signedLabel: string;
  remainingLabel: string;
  collectedCents: bigint | null;
  signedCents: bigint | null;
  remainingCents: bigint | null;
  /**
   * Progress in [0, 1] when signed amount is known and > 0.
   * Null when signed is absent or zero — empty state, never invent 0%.
   */
  progress: number | null;
};

function centsToProgress(collected: bigint, signed: bigint): number {
  if (signed <= BigInt(0)) {
    return 0;
  }
  if (collected <= BigInt(0)) {
    return 0;
  }
  if (collected >= signed) {
    return 1;
  }
  // Ratio as number only for SVG dash math (display uses Decimal strings).
  return Number(collected) / Number(signed);
}

/**
 * Derive home finance ring inputs from dashboard money strings.
 * Does not invent a percentage when signed is missing or zero.
 */
export function buildFinanceRingSnapshot(input: {
  collected: string;
  signed: string;
  signedUncollected: string;
}): FinanceRingSnapshot {
  const collectedCents = tryParseMoneyToCents(input.collected);
  const signedCents = tryParseMoneyToCents(input.signed);
  const remainingCents = tryParseMoneyToCents(input.signedUncollected);

  const progress =
    signedCents !== null && signedCents > BigInt(0) && collectedCents !== null
      ? centsToProgress(collectedCents, signedCents)
      : null;

  return {
    collectedLabel: input.collected,
    signedLabel: input.signed,
    remainingLabel: input.signedUncollected,
    collectedCents,
    signedCents,
    remainingCents,
    progress,
  };
}
