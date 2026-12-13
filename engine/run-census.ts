import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CFG, loadEnv, ROOT, STATIC_VANITY_SUFFIXES } from "./config.js";
loadEnv();
import { BudgetExceeded, CoinGecko } from "./client.js";
import { censusOne, NameCensus } from "./census.js";
import { solanaPlatformMap } from "./enrich.js";
import { nameKey } from "./normalize.js";
import { skippedPools } from "./schemas.js";
import { ATTRIBUTION, SCHEMA, writeSnapshot } from "./snapshot.js";
import { groupIndex, loadIndex, loadSweepState, risingSwarms, vanityPrefixes, vanitySuffixes } from "./sweep.js";
import { fetchTriggers, Trigger } from "./trigger.js";
import { isoNow, log } from "./util.js";

const args = process.argv.slice(2);
const fixtures = args.includes("--fixtures");
const only = args.find((a) => a.startsWith("--only="))?.slice(7).split(",").map((s) => s.toLowerCase());
const limit = Number(args.find((a) => a.startsWith("--limit="))?.slice(8) ?? Infinity);
const concurrency = 3;

if (fixtures) {
  await runFixtures(args.includes("--rpc"));
  process.exit(0);
}

const now = isoNow();
const cg = new CoinGecko({ budget: CFG.budget.census });
let triggers = await fetchTriggers(cg, now);
if (only) triggers = triggers.filter((t) => only.includes(t.name.toLowerCase()) || only.includes(t.symbol.toLowerCase()));
// Fresh names first: they are what the census is for. Established tokens get a shallow scan after.
triggers = [...triggers.filter((t) => !t.established), ...triggers.filter((t) => t.established)].slice(0, limit);
log(`census: ${triggers.length} trending names (${triggers.filter((t) => t.established).length} established)`);

const index = loadIndex();
const ctx = {
  cg,
  now,
  groups: groupIndex(index),
  covered: loadSweepState().covered,
  vanity: vanitySuffixes(index),
  vanityPrefixes: vanityPrefixes(index),
  controlPool: [...index.keys()],
  platform: await solanaPlatformMap(cg),
};

const done: NameCensus[] = [];
const skipped: string[] = [];
let next = 0;
let stop = false;
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (!stop && next < triggers.length) {
      const t = triggers[next++];
      try {
        const c = await censusOne(ctx, t);
        done.push(c);
        log(`${c.label}: wave ${c.counts.current_wave}${c.counts.is_floor ? "+" : ""}, all-time ${c.counts.all_time}, ${c.enumeration.pages} pages, credits ${cg.credits}`);
      } catch (e) {
        if (e instanceof BudgetExceeded) stop = true;
        skipped.push(t.name);
        log(`skip ${t.name}: ${(e as Error).message.slice(0, 160)}`);
      }
    }
  }),
);
for (const t of triggers.slice(next)) skipped.push(t.name);

const trendingKeys = new Set(triggers.map((t) => t.key));
const order = new Map(triggers.map((t, i) => [t.name + t.symbol, i]));
done.sort((a, b) => order.get(a.name + a.symbol)! - order.get(b.name + b.symbol)!);
const file = writeSnapshot({
  schema: SCHEMA,
  run: { at: now, finished_at: isoNow(), credits: cg.credits, names_total: triggers.length, names_done: done.length, skipped, invalid_pools_skipped: skippedPools },
  attribution: ATTRIBUTION,
  rising: risingSwarms(index).slice(0, 20).map((r) => ({ ...r, trending: trendingKeys.has(nameKey(r.name, r.symbol)) })),
  names: done,
});
log(`wrote ${file} · ${done.length}/${triggers.length} names · ${cg.credits} credits`);

/** Keyless end-to-end replay from test/fixtures/mooncat.json (no API key or network needed). */
async function runFixtures(enableRpc: boolean) {
  const f = JSON.parse(readFileSync(join(ROOT, "test", "fixtures", "mooncat.json"), "utf8")) as {
    name: string;
    symbol: string;
    trending: string;
    listed: Record<string, string>;
    now: string;
    mints: { mint: string; launchedAt: string; cgId: string | null; vol: number; dex: string }[];
  };
  const pageSize = 20;
  const mockCg = {
    credits: 0,
    async get(path: string, params: Record<string, unknown> = {}) {
      if (path === "/onchain/search/pools") {
        const page = Number(params.page ?? 1);
        const slice = f.mints.slice((page - 1) * pageSize, page * pageSize);
        return {
          data: slice.map((m) => ({
            id: `solana_P_${m.mint}`,
            type: "pool",
            attributes: { address: `P_${m.mint}`, pool_created_at: m.launchedAt, reserve_in_usd: m.vol > 0 ? "5000" : "50", volume_usd: { h24: String(m.vol) } },
            relationships: { base_token: { data: { id: `solana_${m.mint}` } }, dex: { data: { id: m.dex } } },
          })),
          included: slice.map((m) => ({
            id: `solana_${m.mint}`,
            type: "token",
            attributes: { address: m.mint, name: f.name, symbol: f.symbol, coingecko_coin_id: m.cgId },
          })),
        };
      }
      if (path.startsWith("/onchain/networks/solana/tokens/")) {
        const mint = path.split("/")[5];
        const isListedMint = Object.values(f.listed).includes(mint);
        const holders = isListedMint ? 3747 : mint === f.trending ? 3230 : 24;
        return {
          data: {
            attributes: {
              address: mint,
              name: f.name,
              symbol: f.symbol,
              coingecko_coin_id: isListedMint ? "mooncat" : null,
              gt_verified: isListedMint,
              gt_score: isListedMint ? 72 : 31,
              holders: { count: holders },
              launchpad_details: null,
            },
          },
        };
      }
      return { data: [], included: [] };
    },
  } as unknown as CoinGecko;

  const trigger: Trigger = {
    key: nameKey(f.name, f.symbol),
    name: f.name,
    symbol: f.symbol,
    mints: [f.trending],
    topMint: f.trending,
    rank: 1,
    poolCreatedAt: f.mints.find((m) => m.mint === f.trending)?.launchedAt ?? null,
    cgId: null,
    firstTrendedAt: f.now,
    established: false,
  };
  const controlPool = Array.from(
    { length: 600 },
    (_, i) => `${(1_000_000 + i * 7919).toString(36)}mid${(1_000_000 + i * 104729).toString(36)}`,
  );
  const c = await censusOne(
    {
      cg: mockCg,
      now: f.now,
      groups: new Map(),
      covered: [],
      vanity: new Set(STATIC_VANITY_SUFFIXES),
      vanityPrefixes: new Set(["28", "28j"]),
      controlPool,
      platform: new Map(Object.entries(f.listed)),
      solanaRpc: enableRpc,
    },
    trigger,
  );
  const out = writeSnapshot(
    {
      schema: SCHEMA,
      run: { at: f.now, finished_at: isoNow(), credits: 0, names_total: 1, names_done: 1, skipped: [], invalid_pools_skipped: 0 },
      attribution: ATTRIBUTION,
      rising: [],
      names: [c],
    },
    join(ROOT, "logs", "fixtures-census.json"),
  );
  log(`fixtures replay OK (0 API credits) → ${out}`);
  console.log(`\n${c.headline}`);
  for (const line of c.facts) console.log(`  • ${line}`);
  console.log(`  ${c.method_note}`);
  console.log(`  ${ATTRIBUTION}\n`);
}
