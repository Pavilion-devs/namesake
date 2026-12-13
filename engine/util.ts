import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function readJson<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

export function writeJson(path: string, value: unknown, pretty = true): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, (pretty ? JSON.stringify(value, null, 1) : JSON.stringify(value)) + "\n");
}

/** Stable JSON: object keys sorted recursively. Used for hashing/anchoring. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]]))
      : v,
  );
}

export const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

export const toMs = (iso: string) => Date.parse(iso);
export const isoNow = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
export const dayOf = (iso: string) => iso.slice(0, 10);
export const hhmm = (iso: string) => iso.slice(11, 13) + iso.slice(14, 16);

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const num = (x: unknown): number => {
  const n = typeof x === "number" ? x : parseFloat(String(x ?? ""));
  return Number.isFinite(n) ? n : 0;
};

export const round = (x: number, dp = 3) => Math.round(x * 10 ** dp) / 10 ** dp;

/** Deterministic PRNG (mulberry32) so control samples are reproducible from the run date. */
export function seeded(seedText: string): () => number {
  let a = parseInt(sha256(seedText).slice(0, 8), 16);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const log = (...args: unknown[]) => console.log(`[${isoNow()}]`, ...args);
