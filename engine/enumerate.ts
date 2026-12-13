import { CFG } from "./config.js";
import { BudgetExceeded, CoinGecko } from "./client.js";
import { flattenPools, PoolRow } from "./schemas.js";
import { norm, tier } from "./normalize.js";
import type { IndexEntry, Interval } from "./sweep.js";
import { isCovered } from "./sweep.js";
import { toMs } from "./util.js";

export interface MintRecord {
  mint: string;
  name: string;
  symbol: string;
  launchedAt: string; // earliest pool created_at seen
  cgId: string | null;
  pools: PoolRow[];
  source: "search" | "sweep" | "both";
}

export interface QueryStat {
  query: string;
  pages: number;
  stop: "no_new_same_name" | "empty_page" | "page_cap" | "budget" | "error";
}

export interface Enumeration {
  mints: Map<string, MintRecord>; // T1 only
  sameTicker: number; // T2 count
  related: number; // T3 count
  queries: QueryStat[];
  budgetHit: boolean;
  overlap: { window: Interval[]; search: number; sweep: number; both: number; ratio: number | null };
}

/**
 * Find every mint with the exact same name and ticker.
 * Source 1: search/pools by name (and by ticker if different), paged until two pages in a row add no new same-name mint.
 * Source 2: the hourly sweep index, grouped by name. Mints found only by the sweep are added.
 */
export async function enumerate(
  cg: CoinGecko,
  target: { name: string; symbol: string },
  sweepGroup: IndexEntry[],
  covered: Interval[],
  opts: { pageCap: number },
): Promise<Enumeration> {
  const mints = new Map<string, MintRecord>();
  const t2 = new Set<string>();
  const t3 = new Set<string>();
  const queries: QueryStat[] = [];
  const qs: string[] = [];
  if (target.name.trim()) qs.push(target.name);
  if (target.symbol.trim() && norm(target.symbol) !== norm(target.name)) qs.push(target.symbol);

  let budgetHit = false;
  for (const query of qs) {
    if (budgetHit) break;
    const stat: QueryStat = { query, pages: 0, stop: "page_cap" };
    queries.push(stat);
    let streak = 0;
    for (let page = 1; page <= opts.pageCap; page++) {
      let rows: PoolRow[];
      try {
        rows = flattenPools(await cg.get("/onchain/search/pools", { query, network: "solana", include: "base_token", page }));
      } catch (e) {
        stat.stop = e instanceof BudgetExceeded ? "budget" : "error";
        budgetHit = e instanceof BudgetExceeded;
        if (!budgetHit) console.warn(`search "${query}" p${page}: ${(e as Error).message}`);
        break;
      }
      stat.pages = page;
      if (!rows.length) {
        stat.stop = "empty_page";
        break;
      }
      let added = 0;
      for (const r of rows) {
        const tr = tier(target, r);
        if (tr === "T2") t2.add(r.mint);
        if (tr === "T3") t3.add(r.mint);
        if (tr !== "T1") continue;
        let rec = mints.get(r.mint);
        if (!rec) {
          rec = { mint: r.mint, name: r.name, symbol: r.symbol, launchedAt: r.createdAt ?? "9999", cgId: r.cgId, pools: [], source: "search" };
          mints.set(r.mint, rec);
          added++;
        }
        if (!rec.pools.some((p) => p.pool === r.pool)) rec.pools.push(r);
        if (r.createdAt && (rec.launchedAt === "9999" || toMs(r.createdAt) < toMs(rec.launchedAt))) rec.launchedAt = r.createdAt;
        rec.cgId ??= r.cgId;
      }
      streak = added ? 0 : streak + 1;
      if (streak >= CFG.search.emptyStreakStop) {
        stat.stop = "no_new_same_name";
        break;
      }
    }
  }

  // Cross-check against the sweep: only launches inside windows the sweep fully covered are comparable.
  const searchInWindow = new Set([...mints.values()].filter((m) => isCovered(m.launchedAt, covered)).map((m) => m.mint));
  const sweepInWindow = new Set(sweepGroup.filter((e) => isCovered(e.t, covered)).map((e) => e.m));
  let both = 0;
  for (const m of sweepInWindow) if (searchInWindow.has(m)) both++;
  const union = new Set([...searchInWindow, ...sweepInWindow]).size;

  for (const e of sweepGroup) {
    const rec = mints.get(e.m);
    if (rec) {
      rec.source = "both";
      if (rec.launchedAt === "9999" || toMs(e.t) < toMs(rec.launchedAt)) rec.launchedAt = e.t;
    } else {
      mints.set(e.m, { mint: e.m, name: e.n, symbol: e.s, launchedAt: e.t, cgId: null, pools: [], source: "sweep" });
    }
  }

  return {
    mints,
    sameTicker: t2.size,
    related: t3.size,
    queries,
    budgetHit,
    overlap: { window: covered, search: searchInWindow.size, sweep: sweepInWindow.size, both, ratio: union ? both / union : null },
  };
}
