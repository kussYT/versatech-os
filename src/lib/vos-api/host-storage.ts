/**
 * Métriques locales du process Next.js pour le HUD widget (disque, RAM, charge).
 * Lecture OS uniquement (`fs.statfs`, `os.freemem` / `totalmem`, `os.loadavg`) — pas de secret,
 * pas d’appel VPS distant. Si une lecture échoue, le champ concerné est `null`.
 */

import os from "node:os";

export type VosCockpitStorage = {
  /** GiB libres (1 GiB = 1024³ octets), arrondi à 0,1. */
  freeGiB: number;
  /** Capacité totale en GiB, arrondi à 0,1. */
  totalGiB: number;
  /** Ratio utiliséé 0..1. */
  usedRatio: number;
};

export type VosCockpitMemory = {
  freeGiB: number;
  totalGiB: number;
  usedRatio: number;
};

export type VosCockpitLoad = {
  /** Charge moyenne 1 minute (`os.loadavg()[0]`). */
  load1: number;
  /** Nombre de cœurs logiques. */
  cores: number;
  /** load1 / cores, borné 0..1 pour l’affichage. */
  loadRatio: number;
};

/** Bloc hôte du cockpit : chaque métrique peut être absente indépendamment. */
export type VosCockpitHost = {
  memory: VosCockpitMemory | null;
  load: VosCockpitLoad | null;
};

const GIB = 1024 ** 3;

function toNumber(value: number | bigint): number {
  return typeof value === "bigint" ? Number(value) : value;
}

function roundGiB(bytes: number): number {
  return Math.round((bytes / GIB) * 10) / 10;
}

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, Math.round(value * 1000) / 1000));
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
  const totalGiB = roundGiB(totalBytes);
  const freeGiB = roundGiB(freeBytes);
  if (totalGiB <= 0) return null;
  const usedRatio = clampRatio(1 - freeBytes / totalBytes);
  return { freeGiB, totalGiB, usedRatio };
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

/** Conversion pure mémoire (tests sans I/O). */
export function memoryFromBytes(freeBytes: number, totalBytes: number): VosCockpitMemory | null {
  if (!Number.isFinite(freeBytes) || !Number.isFinite(totalBytes) || totalBytes <= 0 || freeBytes < 0) {
    return null;
  }
  const free = Math.min(freeBytes, totalBytes);
  const totalGiB = roundGiB(totalBytes);
  if (totalGiB <= 0) return null;
  return {
    freeGiB: roundGiB(free),
    totalGiB,
    usedRatio: clampRatio(1 - free / totalBytes),
  };
}

export function readHostMemory(): VosCockpitMemory | null {
  try {
    return memoryFromBytes(os.freemem(), os.totalmem());
  } catch {
    return null;
  }
}

/** Conversion pure charge (tests sans I/O). */
export function loadFromAvg(load1: number, cores: number): VosCockpitLoad | null {
  if (!Number.isFinite(load1) || load1 < 0 || !Number.isFinite(cores) || cores < 1) {
    return null;
  }
  const safeCores = Math.max(1, Math.floor(cores));
  return {
    load1: Math.round(load1 * 100) / 100,
    cores: safeCores,
    loadRatio: clampRatio(load1 / safeCores),
  };
}

export function readHostLoad(): VosCockpitLoad | null {
  try {
    const avg = os.loadavg();
    return loadFromAvg(avg[0] ?? 0, os.cpus().length || 1);
  } catch {
    return null;
  }
}

export function readHostMetrics(): VosCockpitHost {
  return {
    memory: readHostMemory(),
    load: readHostLoad(),
  };
}
