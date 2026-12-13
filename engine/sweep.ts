import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { join } from "node:path";
import { CFG, DATA, STATIC_VANITY_SUFFIXES } from "./config.js";
import { CoinGecko, BudgetExceeded } from "./client.js";
import { flattenPools } from "./schemas.js";
import { nameKey } from "./normalize.js";
import { displaySafety } from "./redact.js";
import { isoNow, log, median, readJson, toMs, writeJson } from "./util.js";

/** One newly seen mint in the rolling name index (onchain facts only, no CoinGecko metrics). */
export interface IndexEntry {
  m: string; // mint
  n: string; // name
  s: string; // symbol
  t: string; // first pool created at
  d: string | null; // dex
  p: string; // pool
}

export interface Interval {
  from: string;
  to: string;
}

export interface SweepState {
  newest: string | null; // newest pool_created_at seen so far
  covered: Interval[]; // continuous windows the sweep has fully paged through
  lastRun: string | null;
}

const STATE = join(DATA, "state", "sweep.json");
const INDEX_DIR = join(DATA, "index");

export function mergeIntervals(xs: Interval[]): Interval[] {
  const s = [...xs].sort((a, b) => toMs(a.from) - toMs(b.from));
  const out: Interval[] = [];
  for (const iv of s) {
    const last = out[out.length - 1];
    if (last && toMs(iv.from) <= toMs(last.to)) {
      if (toMs(iv.to) > toMs(last.to)) last.to = iv.to;
    } else out.push({ ...iv });
  }
  return out;
}

export const isCovered = (iso: string, covered: Interval[]) =>
  covered.some((iv) => toMs(iso) >= toMs(iv.from) && toMs(iso) <= toMs(iv.to));

/**
 * Page the newest Solana pools (megafilter, newest first) back to where the last sweep stopped.
 * In-order paging: new pools arriving mid-sweep push items to later pages (duplicates, never gaps).
 */
export async function runSweep(cg: CoinGecko, now = isoNow()) {
  const state = readJson<SweepState>(STATE, { newest: null, covered: [], lastRun: null });
  const stopAt = state.newest ? toMs(state.newest) - CFG.sweep.overlapMinutes * 60_000 : -Infinity;
  const seen = new Map<string, IndexEntry>();
  let newest: string | null = null;
  let oldest: string | null = null;
  let pages = 0;
  let stop = "page_cap";
  try {
    for (let page = 1; page <= CFG.budget.sweep; page++) {
      const raw = await cg.get("/onchain/pools/megafilter", {
        networks: "solana",
        sort: "pool_created_at_desc",
        include: "base_token",
        page,
      });
      pages = page;
      const rows = flattenPools(raw);
      if (!rows.length) {
        stop = "empty_page";
        break;
      }
      for (const r of rows) {
        if (!r.createdAt || !r.mint) continue;
        const rMs = toMs(r.createdAt);
        if (!Number.isFinite(rMs)) continue;
        if (!newest || rMs > toMs(newest)) newest = r.createdAt;
        if (!oldest || rMs < toMs(oldest)) oldest = r.createdAt;
        const prev = seen.get(r.mint);
        if (!prev || rMs < toMs(prev.t)) seen.set(r.mint, { m: r.mint, n: r.name, s: r.symbol, t: r.createdAt, d: r.dex, p: r.pool });
      }
      if (oldest && toMs(oldest) < stopAt) {
        stop = "reached_previous_sweep";
        break;
      }
    }
  } catch (e) {
    if (!(e instanceof BudgetExceeded)) throw e;
    stop = "budget";
  }

  // Coverage: [oldest seen, newest seen] is fully paged. It joins the previous window only if we reached it.
  const covered = [...state.covered];
  if (oldest && newest) {
    const from = stop === "reached_previous_sweep" && state.newest ? state.newest : oldest;
    covered.push({ from: toMs(from) < toMs(oldest) ? from : oldest, to: newest });
  }
  const cutoff = Date.now() - CFG.sweep.retainDays * 86_400_000;
  const next: SweepState = {
    newest: newest && (!state.newest || toMs(newest) > toMs(state.newest)) ? newest : state.newest,
    covered: mergeIntervals(covered).filter((iv) => toMs(iv.to) >= cutoff),
    lastRun: now,
  };

  const entries = [...seen.values()];
  writeShard(now, entries);
  pruneIndex(cutoff);
  writeJson(STATE, next);
  log(`sweep: ${pages} pages, ${entries.length} mints, stop=${stop}, window ${oldest} → ${newest}`);
  return { pages, mints: entries.length, stop, oldest, newest, credits: cg.credits };
}

function writeShard(now: string, entries: IndexEntry[]) {
  const dir = join(INDEX_DIR, now.slice(0, 10));
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${now.slice(11, 13)}${now.slice(14, 16)}.ndjson.gz`);
  writeFileSync(file, gzipSync(entries.map((e) => JSON.stringify(e)).join("\n")));
}

const DAY_DIR = /^\d{4}-\d{2}-\d{2}$/;

function pruneIndex(cutoffMs: number) {
  if (!existsSync(INDEX_DIR)) return;
  for (const ent of readdirSync(INDEX_DIR, { withFileTypes: true })) {
    if (!ent.isDirectory() || !DAY_DIR.test(ent.name)) continue;
    if (toMs(`${ent.name}T23:59:59Z`) < cutoffMs) rmSync(join(INDEX_DIR, ent.name), { recursive: true, force: true });
  }
}

/** Load the rolling index, deduped by mint (earliest launch wins). */
export function loadIndex(dir = INDEX_DIR): Map<string, IndexEntry> {
  const out = new Map<string, IndexEntry>();
  if (!existsSync(dir)) return out;
  const days = readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && DAY_DIR.test(d.name))
    .map((d) => d.name)
    .sort();
  for (const day of days) {
    for (const f of readdirSync(join(dir, day)).filter((x) => x.endsWith(".ndjson.gz"))) {
      const text = gunzipSync(readFileSync(join(dir, day, f))).toString("utf8");
      for (const line of text.split("\n")) {
        if (!line) continue;
        const e = JSON.parse(line) as IndexEntry;
        const prev = out.get(e.m);
        if (!prev || toMs(e.t) < toMs(prev.t)) out.set(e.m, e);
      }
    }
  }
  return out;
}

export const loadSweepState = () => readJson<SweepState>(STATE, { newest: null, covered: [], lastRun: null });

/** Group the index by exact name+ticker. */
export function groupIndex(index: Map<string, IndexEntry>): Map<string, IndexEntry[]> {
  const g = new Map<string, IndexEntry[]>();
  for (const e of index.values()) {
    const k = nameKey(e.n, e.s);
    let arr = g.get(k);
    if (!arr) g.set(k, (arr = []));
    arr.push(e);
  }
  return g;
}

/** Launchpad vanity suffixes: static list plus any suffix carried by ≥0.1% of indexed mints. */
export function vanitySuffixes(index: Map<string, IndexEntry>): Set<string> {
  const counts = new Map<string, number>();
  for (const e of index.values()) {
    const s = e.m.slice(-CFG.address.suffixLen);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  const min = Math.max(5, index.size * CFG.address.vanityMinShare);
  const out = new Set(STATIC_VANITY_SUFFIXES);
  for (const [s, c] of counts) if (c >= min) out.add(s);
  return out;
}

/**
 * Vanity prefixes a grinder or launchpad produces far above chance (case-insensitive):
 * 3-char prefixes on ≥0.1% of indexed mints (e.g. "28j"), and 2-char prefixes at >4× the median 2-char rate (e.g. "28").
 */
export function vanityPrefixes(index: Map<string, IndexEntry>): Set<string> {
  const out = new Set<string>();
  const count = (len: number) => {
    const c = new Map<string, number>();
    for (const m of index.keys()) {
      const p = m.slice(0, len).toLowerCase();
      c.set(p, (c.get(p) ?? 0) + 1);
    }
    return c;
  };
  const min3 = Math.max(5, index.size * CFG.address.vanityMinShare);
  for (const [p, c] of count(3)) if (c >= min3) out.add(p);
  const c2 = count(2);
  const med = median([...c2.values()]) ?? 0;
  if (index.size >= 1000) for (const [p, c] of c2) if (c > 4 * med && c >= 10) out.add(p);
  return out;
}

export interface RisingSwarm {
  name: string;
  symbol: string;
  display_safe: boolean;
  display_label: string;
  count: number;
  first: string;
  last: string;
  per_hour_peak: number;
}

/** Same-name groups forming in the last N hours, from the sweep alone (no extra API calls). */
export function risingSwarms(index: Map<string, IndexEntry>, now = Date.now()): RisingSwarm[] {
  const since = now - CFG.sweep.risingWindowHours * 3_600_000;
  const recent = new Map([...index].filter(([, e]) => toMs(e.t) >= since));
  const out: RisingSwarm[] = [];
  for (const arr of groupIndex(recent).values()) {
    if (arr.length < CFG.sweep.risingMinGroup) continue;
    const ts = arr.map((e) => toMs(e.t)).sort((a, b) => a - b);
    const n = arr[0].n, s = arr[0].s;
    const rawLabel = n.trim().toLowerCase() === s.trim().toLowerCase() ? n.trim() : `${n.trim()} ($${s.trim()})`;
    const safety = displaySafety(n, s, rawLabel);
    out.push({
      name: n,
      symbol: s,
      ...safety,
      count: arr.length,
      first: new Date(ts[0]).toISOString(),
      last: new Date(ts[ts.length - 1]).toISOString(),
      per_hour_peak: peakWindow(ts, 3_600_000),
    });
  }
  return out.sort((a, b) => b.count - a.count);
}

/** Max number of timestamps inside any window of `windowMs` (two pointers over sorted input). */
export function peakWindow(sortedMs: number[], windowMs: number): number {
  let best = 0;
  let j = 0;
  for (let i = 0; i < sortedMs.length; i++) {
    while (sortedMs[i] - sortedMs[j] > windowMs) j++;
    best = Math.max(best, i - j + 1);
  }
  return best;
}
