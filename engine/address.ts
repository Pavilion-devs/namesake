import { CFG } from "./config.js";
import { round, seeded } from "./util.js";

export interface AddressGroup {
  kind: "prefix+suffix" | "prefix" | "suffix";
  prefix: string | null; // as typed by the first mint in the group
  suffix: string | null;
  mints: string[];
  /** Which notable mint (outside or inside the group) shares this pattern. */
  echoes: ("trending" | "leader" | "listed" | "first")[];
}

export interface AddressResult {
  groups: AddressGroup[];
  similar_mints: number; // mints in any group
  similar_share: number | null;
  /** Reported as a finding only when ≥3 look-alike tokens AND more than twice the control sample. */
  exceeds_control: boolean;
  control: { n: number; similar_mints: number; sample_from: string };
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
  const prefixOnly = bucket(pre).map((g) => g.filter((m) => !inBoth.has(m))).filter((g) => g.length > 1);
  const suffixOnly = bucket(suf).map((g) => g.filter((m) => !inBoth.has(m))).filter((g) => g.length > 1);

  const mk = (kind: AddressGroup["kind"], g: string[]): AddressGroup => {
    const p = kind !== "suffix" ? mode(g.map((m) => m.slice(0, P))) : null;
    const s = kind !== "prefix" ? mode(g.map((m) => m.slice(-S))) : null;
    const echoes = (Object.entries(notable) as [AddressGroup["echoes"][number], string][])
      .filter(([, n]) => n && (!p || n.slice(0, P).toLowerCase() === p.toLowerCase()) && (!s || n.slice(-S).toLowerCase() === s.toLowerCase()))
      .map(([k]) => k);
    return { kind, prefix: p, suffix: s, mints: g, echoes };
  };
  return [
    ...both.map((g) => mk("prefix+suffix", g)),
    ...prefixOnly.map((g) => mk("prefix", g)),
    ...suffixOnly.map((g) => mk("suffix", g)),
  ].sort((a, b) => b.mints.length - a.mints.length);
}

/** Most common spelling (ties: first seen), so "4Hn2" beats "4hn2" when it is the usual casing. */
function mode(xs: string[]): string {
  const c = new Map<string, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0][0];
}

/** Wave result plus a same-size control drawn (deterministically) from unrelated sweep mints. */
export function addressAnalysis(
  waveMints: string[],
  vanity: Set<string>,
  notable: Partial<Record<AddressGroup["echoes"][number], string>>,
  controlPool: string[],
  seed: string,
  vanityPrefixes: Set<string> = new Set(),
): AddressResult {
  const groups = similarGroups(waveMints, vanity, notable, vanityPrefixes);
  const similar = new Set(groups.flatMap((g) => g.mints)).size;
  const rnd = seeded(seed);
  const pool = [...controlPool];
  const n = Math.min(waveMints.length, pool.length);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rnd() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const sample = pool.slice(0, n);
  const ctrl = new Set(similarGroups(sample, vanity, {}, vanityPrefixes).flatMap((g) => g.mints)).size;
  return {
    groups,
    similar_mints: similar,
    similar_share: waveMints.length ? round(similar / waveMints.length, 4) : null,
    exceeds_control: similar >= 3 && similar > 2 * ctrl,
    control: { n, similar_mints: ctrl, sample_from: "unrelated mints from the hourly sweep" },
    vanity_suffixes_excluded: vanity.size,
    vanity_prefixes_excluded: [...vanityPrefixes].sort(),
  };
}
