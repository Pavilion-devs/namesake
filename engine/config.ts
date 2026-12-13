import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Load .env without printing anything. Existing env vars win (GitHub Actions secrets). */
export function loadEnv(file = ".env"): void {
  const p = resolve(file);
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const [, k, raw] = m;
    if (process.env[k] !== undefined) continue;
    process.env[k] = raw.replace(/^["']|["']$/g, "");
  }
}

export const ROOT = resolve(process.env.NAMESAKE_ROOT ?? ".");
export const DATA = resolve(ROOT, "data");

/** Tunables. Every threshold the method uses lives here so /method can print them. */
export const CFG = {
  api: {
    base: "https://pro-api.coingecko.com/api/v3",
    rpm: 400, // under the 500 rpm Analyst cap, leaves room for retries
    concurrency: 6,
    maxRetries: 5,
  },
  budget: {
    census: 2500, // credits per census run, hard stop
    sweep: 400, // pages per sweep run, hard stop
    daily: 400,
  },
  trigger: { pages: 3 },
  search: {
    pageCap: 40, // per query, fresh names
    shallowPageCap: 5, // per query, established tokens
    emptyStreakStop: 2, // stop after N pages in a row with no new same-name mint
  },
  wave: {
    gapDays: 7, // a pause longer than this starts a new wave
    recentDays: 7, // the current wave must have a launch within this many days
    burstWindowMin: 60,
  },
  established: { minAgeDays: 30 }, // listed + older than this = established (shallow scan)
  sweep: { overlapMinutes: 10, risingWindowHours: 6, risingMinGroup: 10, retainDays: 7 },
  listing: { inactiveShare: 0.01 }, // older listed namesake with < 1% of wave volume = inactive
  exit: { dormantVolumeUsd: 100, goneReserveUsd: 100, minAgeHours: 24 },
  wash: { maxHoldersForFlag: 50, minVolumeForFlag: 1_000_000, tradesPerTraderFlag: 100 },
  address: { prefixLen: 4, suffixLen: 4, vanityMinShare: 0.001, vanityPrefixLen: 3, controlDraws: 50, maxPValue: 0.05 },
  floor: { minOverlap: 0.95, minOverlapSample: 10 }, // exact count only if search ran out AND ≥10 sweep-window tokens agree ≥95%
};

/** Quote and major tokens that should never be censused as triggers. */
export const SKIP_MINTS = new Set([
  "So11111111111111111111111111111111111111112", // wSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

/** Launchpad vanity suffixes known before any sweep data (the sweep adds more). */
export const STATIC_VANITY_SUFFIXES = ["pump", "bonk", "moon", "BAGS", "ETCH", "STNK", "jupx", "boop", "bags"];

/** Pools where a low reserve means "not bonded yet", not "liquidity removed". */
export const BONDING_DEXES = new Set(["pump-fun", "meteora-dbc", "letsbonk-fun", "raydium-launchlab", "moonshot", "moonit", "bags-fm", "boop-fun", "heaven", "wavebreak", "stonkfun"]);
