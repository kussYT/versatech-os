/**
 * Espace disque du hôte qui exécute Next.js (chemin minimal pour le HUD « Go restants »).
 * Aucune métrique VPS distante : lecture locale `fs.statfs` uniquement.
 * Si la lecture échoue (sandbox, OS), le cockpit renvoie `storage: null`.
 */

export type VosCockpitStorage = {
  /** GiB libres (1 GiB = 1024³ octets), arrondi à 0,1. */
  freeGiB: number;
  /** Capacité totale en GiB, arrondi à 0,1. */
  totalGiB: number;
  /** Ratio utiliséé 0..1. */
  usedRatio: number;
};

const GIB = 1024 ** 3;

function toNumber(value: number | bigint): number {
  return typeof value === "bigint" ? Number(value) : value;
}

/** Conversion pure depuis un résultat type `fs.statfs` (tests sans I/O). */
export function storageFromStatfs(stat: {
  bavail: number | bigint;
  blocks: number | bigint;
  bsize: number | bigint;
}): VosCockpitStorage | null {
  const bsize = toNumber(stat.bsize);
  const blocks = toNumber(stat.blocks);
  const bavail = toNumber(stat.bavail);
  if (!Number.isFinite(bsize) || bsize <= 0 || !Number.isFinite(blocks) || blocks <= 0) {
    return null;
  }
  if (!Number.isFinite(bavail) || bavail < 0) {
    return null;
  }
  const totalBytes = blocks * bsize;
  const freeBytes = Math.min(bavail, blocks) * bsize;
  const totalGiB = Math.round((totalBytes / GIB) * 10) / 10;
  const freeGiB = Math.round((freeBytes / GIB) * 10) / 10;
  if (totalGiB <= 0) return null;
  const usedRatio = Math.min(1, Math.max(0, 1 - freeBytes / totalBytes));
  return { freeGiB, totalGiB, usedRatio: Math.round(usedRatio * 1000) / 1000 };
}

/** Lecture locale du volume qui porte `path` (défaut : répertoire de travail du process). */
export async function readHostStorage(path: string = process.cwd()): Promise<VosCockpitStorage | null> {
  try {
    const { statfs } = await import("node:fs/promises");
    return storageFromStatfs(await statfs(path));
  } catch {
    return null;
  }
}
