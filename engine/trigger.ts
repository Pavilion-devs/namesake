import { join } from "node:path";
import { CFG, DATA, SKIP_MINTS } from "./config.js";
import { CoinGecko } from "./client.js";
import { flattenPools } from "./schemas.js";
import { nameKey } from "./normalize.js";
import { readJson, toMs, writeJson } from "./util.js";

export interface Trigger {
  key: string; // nameKey
  name: string;
  symbol: string;
  mints: string[]; // trending mints with this exact name (usually 1)
  topMint: string; // highest trending rank
  rank: number; // best trending position (1-based)
  poolCreatedAt: string | null; // earliest pool of the top mint seen on the trending list
  cgId: string | null;
  firstTrendedAt: string;
  established: boolean; // CoinGecko-listed and older than N days: shallow scan only
}

const STATE = join(DATA, "state", "trending.json");

/** Trending pools p1..N → unique trigger names, with first-seen-trending tracked across runs. */
export async function fetchTriggers(cg: CoinGecko, now: string): Promise<Trigger[]> {
  const seen = readJson<Record<string, string>>(STATE, {}); // mint → first seen trending
  const byKey = new Map<string, Trigger>();
  let rank = 0;
  for (let page = 1; page <= CFG.trigger.pages; page++) {
    const rows = flattenPools(await cg.get("/onchain/networks/solana/trending_pools", { include: "base_token", page }));
    for (const r of rows) {
      rank++;
      if (!r.mint || SKIP_MINTS.has(r.mint) || !(r.name || r.symbol)) continue;
      seen[r.mint] ??= now;
      const key = nameKey(r.name, r.symbol);
      const t = byKey.get(key);
      if (!t) {
        byKey.set(key, {
          key,
          name: r.name,
          symbol: r.symbol,
          mints: [r.mint],
          topMint: r.mint,
          rank,
          poolCreatedAt: r.createdAt,
          cgId: r.cgId,
          firstTrendedAt: seen[r.mint],
          established: false,
        });
      } else {
        if (!t.mints.includes(r.mint)) t.mints.push(r.mint);
        if (r.mint === t.topMint && r.createdAt && (!t.poolCreatedAt || toMs(r.createdAt) < toMs(t.poolCreatedAt))) t.poolCreatedAt = r.createdAt;
        t.cgId ??= r.cgId;
        if (toMs(seen[r.mint]) < toMs(t.firstTrendedAt)) t.firstTrendedAt = seen[r.mint];
      }
    }
  }
  const minAge = CFG.established.minAgeDays * 86_400_000;
  for (const t of byKey.values()) {
    t.established = Boolean(t.cgId) && !!t.poolCreatedAt && toMs(now) - toMs(t.poolCreatedAt) > minAge;
  }
  writeJson(STATE, seen);
  return [...byKey.values()].sort((a, b) => a.rank - b.rank);
}
