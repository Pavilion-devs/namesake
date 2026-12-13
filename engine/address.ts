import { CFG } from "./config.js";
import { round, seeded } from "./util.js";

export interface AddressGroup {
  kind: "prefix+suffix" | "prefix" | "suffix";
  prefix: string | null; // as typed by the first mint in the group
  suffix: string | null;
  mints: string[];
  /** True when these mints extend a prefix+suffix group on one side only. */
  extends_full?: boolean;
  /** Which notable mint (outside or inside the group) shares this pattern. */
  echoes: ("trending" | "leader" | "listed" | "first")[];
}

export interface AddressResult {
  groups: AddressGroup[];
  similar_mints: number; // mints in any group
  similar_share: number | null;
  /** Reported as a finding only when ≥3 look-alike tokens, >2× bootstrap control mean, and empirical p ≤ 0.05. */
  exceeds_control: boolean;
  control: {
    n: number;
    draws: number;
    similar_mints: number; // mean across bootstrap draws
    max_similar: number;
    p_value: number | null;
    sample_from: string;
  };
  vanity_suffixes_excluded: number;
  vanity_prefixes_excluded: string[];
}

/**
 * Address similarity inside a wave. Humans check the first/last few characters, case-insensitively,
 * so matching is case-insensitive on 4 leading and 4 trailing characters.
 * Launchpad vanity suffixes (…pump, …bonk, learned from the sweep) never count.
 */
export function similarGroups(
  mints: string[],
  vanity: Set<string>,
  notable: Partial<Record<AddressGroup["echoes"][number], string>> = {},
  vanityPrefixes: Set<string> = new Set(),
): AddressGroup[] {
  const P = CFG.address.prefixLen, S = CFG.address.suffixLen, VP = CFG.address.vanityPrefixLen;
  const vanityLc = new Set([...vanity].map((v) => v.toLowerCase()));
  const isVanity = (m: string) => vanityPrefixes.has(m.slice(0, 2).toLowerCase()) || vanityPrefixes.has(m.slice(0, VP).toLowerCase());
  const pre = (m: string) => (isVanity(m) ? null : m.slice(0, P).toLowerCase());
  const suf = (m: string) => {
    const s = m.slice(-S);
    return vanityLc.has(s.toLowerCase()) ? null : s.toLowerCase();
  };
  const bucket = (f: (m: string) => string | null) => {
    const g = new Map<string, string[]>();
    for (const m of mints) {
      const k = f(m);
      if (!k) continue;
      (g.get(k) ?? g.set(k, []).get(k)!).push(m);
    }
    return [...g.values()].filter((v) => v.length > 1);
  };
  const both = bucket((m) => (suf(m) && pre(m) ? `${pre(m)}|${suf(m)}` : null));
  const inBoth = new Set(both.flat());
  // Keep every prefix/suffix bucket of size ≥2 that has ≥1 mint not already in a prefix+suffix group,
  // so a single extra mint echoing a prefix+suffix group's prefix or suffix is captured rather than dropped.
  const prefixOnly = bucket(pre)
    .map((full) => ({ full, extra: full.filter((m) => !inBoth.has(m)) }))
    .filter((x) => x.extra.length > 0);
  const suffixOnly = bucket(suf)
    .map((full) => ({ full, extra: full.filter((m) => !inBoth.has(m)) }))
    .filter((x) => x.extra.length > 0);

  const mk = (kind: AddressGroup["kind"], g: string[], spellingSource = g, extendsFull = false): AddressGroup => {
    const p = kind !== "suffix" ? mode(spellingSource.map((m) => m.slice(0, P))) : null;
    const s = kind !== "prefix" ? mode(spellingSource.map((m) => m.slice(-S))) : null;
    const echoes = (Object.entries(notable) as [AddressGroup["echoes"][number], string][])
      .filter(([, n]) => n && (!p || n.slice(0, P).toLowerCase() === p.toLowerCase()) && (!s || n.slice(-S).toLowerCase() === s.toLowerCase()))
      .map(([k]) => k);
    return { kind, prefix: p, suffix: s, mints: g, ...(extendsFull ? { extends_full: true } : {}), echoes };
  };
  return [
    ...both.map((g) => mk("prefix+suffix", g)),
    ...prefixOnly.map((x) => mk("prefix", x.extra, x.full, x.extra.length < x.full.length)),
    ...suffixOnly.map((x) => mk("suffix", x.extra, x.full, x.extra.length < x.full.length)),
  ].sort((a, b) => b.mints.length - a.mints.length);
}

/** Most common spelling (ties: first seen), so "4Hn2" beats "4hn2" when it is the usual casing. */
function mode(xs: string[]): string {
  const c = new Map<string, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0][0];
}

/** Wave result plus a deterministic multi-draw bootstrap control from unrelated sweep mints. */
export function addressAnalysis(
  waveMints: string[],
  vanity: Set<string>,
  notable: Partial<Record<AddressGroup["echoes"][number], string>>,
  controlPool: string[],
  seed: string,
  vanityPrefixes: Set<string> = new Set(),
  draws = CFG.address.controlDraws,
): AddressResult {
  const groups = similarGroups(waveMints, vanity, notable, vanityPrefixes);
  const similar = new Set(groups.flatMap((g) => g.mints)).size;
  const rnd = seeded(seed);
  const pool = [...controlPool];
  const n = Math.min(waveMints.length, pool.length);
  const numDraws = n >= 2 ? Math.max(1, draws) : 0;
  let sumCtrl = 0;
  let maxCtrl = 0;
  let geCount = 0;
  for (let d = 0; d < numDraws; d++) {
    for (let i = 0; i < n; i++) {
      const j = i + Math.floor(rnd() * (pool.length - i));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const sample = pool.slice(0, n);
    const ctrl = new Set(similarGroups(sample, vanity, {}, vanityPrefixes).flatMap((g) => g.mints)).size;
    sumCtrl += ctrl;
    if (ctrl > maxCtrl) maxCtrl = ctrl;
    if (ctrl >= similar) geCount++;
  }
  const meanCtrl = numDraws ? round(sumCtrl / numDraws, 2) : 0;
  const pValue = numDraws ? round((geCount + 1) / (numDraws + 1), 4) : null;
  return {
    groups,
    similar_mints: similar,
    similar_share: waveMints.length ? round(similar / waveMints.length, 4) : null,
    exceeds_control: similar >= 3 && similar > 2 * meanCtrl && (pValue == null || pValue <= CFG.address.maxPValue),
    control: {
      n,
      draws: numDraws,
      similar_mints: meanCtrl,
      max_similar: maxCtrl,
      p_value: pValue,
      sample_from: "unrelated mints from the hourly sweep",
    },
    vanity_suffixes_excluded: vanity.size,
    vanity_prefixes_excluded: [...vanityPrefixes].sort(),
  };
}
