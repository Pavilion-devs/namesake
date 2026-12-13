/** Name/ticker normalization and same-name tiers. */

const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;

export function norm(s: string | null | undefined): string {
  return (s ?? "").normalize("NFKC").replace(ZERO_WIDTH, "").toLocaleLowerCase("und").replace(/\s+/g, " ").trim();
}

/** Group key for exact same name AND ticker (tier T1). */
export const nameKey = (name: string | null | undefined, symbol: string | null | undefined) => `${norm(name)}\u0000${norm(symbol)}`;

export type Tier = "T1" | "T2" | "T3" | null;

/**
 * T1 same name: name and ticker both equal (after normalization).
 * T2 same ticker: ticker equal, name differs.
 * T3 related: name/ticker swapped, or the root name appears inside the other name.
 */
export function tier(target: { name: string; symbol: string }, cand: { name: string; symbol: string }): Tier {
  const tn = norm(target.name), ts = norm(target.symbol);
  const cn = norm(cand.name), cs = norm(cand.symbol);
  if (!cn && !cs) return null;
  if (cn === tn && cs === ts) return "T1";
  if (ts && cs === ts) return "T2";
  if ((cs === tn && tn) || (cn === ts && ts)) return "T3";
  if (tn.length >= 4 && cn.includes(tn)) return "T3";
  return null;
}

/** URL slug for a name/ticker pair. Non-latin names fall back to a short hash-like code. */
export function slugFor(name: string, symbol: string): string {
  const base = (norm(name) === norm(symbol) ? norm(name) : `${norm(name)}-${norm(symbol)}`)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  if (base.length >= 2) return base;
  let h = 0;
  for (const ch of `${name}|${symbol}`) h = (Math.imul(h, 31) + ch.codePointAt(0)!) >>> 0;
  return `n-${h.toString(36)}`;
}
