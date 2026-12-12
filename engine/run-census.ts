import { CFG, loadEnv } from "./config.js";
loadEnv();
import { BudgetExceeded, CoinGecko } from "./client.js";
import { censusOne, NameCensus } from "./census.js";
import { solanaPlatformMap } from "./enrich.js";
import { nameKey } from "./normalize.js";
import { skippedPools } from "./schemas.js";
import { ATTRIBUTION, SCHEMA, writeSnapshot } from "./snapshot.js";
import { groupIndex, loadIndex, loadSweepState, risingSwarms, vanityPrefixes, vanitySuffixes } from "./sweep.js";
import { fetchTriggers } from "./trigger.js";
import { isoNow, log } from "./util.js";

const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith("--only="))?.slice(7).split(",").map((s) => s.toLowerCase());
const limit = Number(args.find((a) => a.startsWith("--limit="))?.slice(8) ?? Infinity);
const concurrency = 3;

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
