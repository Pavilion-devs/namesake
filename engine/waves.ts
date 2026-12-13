import { BONDING_DEXES, CFG } from "./config.js";
import type { MintRecord } from "./enumerate.js";
import type { TokenFacts } from "./enrich.js";
import { peakWindow } from "./sweep.js";
import { median, round, toMs } from "./util.js";

export interface WaveSummary {
  start: string;
  end: string;
  count: number;
  peak_hour: number;
}

export type ListingState = "listed-in-wave" | "listed-older-active" | "listed-older-inactive" | "no-listed-mint";

export interface Listing {
  state: ListingState;
  mint: string | null;
  coin_id: string | null;
  launched_at: string | null;
  platform_match: boolean | null; // CoinGecko /coins/list Solana address equals the mint
  gt_verified: boolean | null;
  holders: number | null;
  share_vs_wave: number | null; // its 24h volume / (wave + its volume)
}

export interface MintView {
  mint: string;
  launched_at: string;
  rank: number | null; // launch rank within the current wave
  wave: number; // index into waves[]
  dex: string | null;
  vol24: number;
  reserve: number;
  listed: boolean;
  source: MintRecord["source"];
}

export const mintVolume = (m: MintRecord) => m.pools.reduce((s, p) => s + p.volume24hUsd, 0);
export const mintReserve = (m: MintRecord) => m.pools.reduce((s, p) => s + p.reserveUsd, 0);
const topPool = (m: MintRecord) => [...m.pools].sort((a, b) => b.volume24hUsd - a.volume24hUsd)[0];

/** Split launches into waves wherever there is a pause longer than gapDays. Input must be sorted by launch. */
export function splitWaves(sorted: MintRecord[], gapDays = CFG.wave.gapDays): MintRecord[][] {
  const waves: MintRecord[][] = [];
  let cur: MintRecord[] = [];
  for (const m of sorted) {
    if (cur.length && toMs(m.launchedAt) - toMs(cur[cur.length - 1].launchedAt) > gapDays * 86_400_000) {
      waves.push(cur);
      cur = [];
    }
    cur.push(m);
  }
  if (cur.length) waves.push(cur);
  return waves;
}

export function isListed(m: MintRecord, platform: Map<string, string>): { listed: boolean; platformMatch: boolean | null } {
  if (!m.cgId) return { listed: false, platformMatch: null };
  const addr = platform.get(m.cgId);
  if (addr === undefined) return { listed: true, platformMatch: null }; // id known to GeckoTerminal, not in list snapshot
  return { listed: addr === m.mint, platformMatch: addr === m.mint };
}

export type WaveContext = "in-wave" | "older-trending-swarmed" | "no-current-wave";

export interface WaveAnalysis {
  wave_context: WaveContext;
  trending_launched_at: string | null;
  waves: WaveSummary[];
  current: null | {
    start: string;
    end: string;
    n: number;
    peak_hour: number;
    median_gap_s: number | null;
    first: { mint: string; launched_at: string };
    trending: { mint: string; rank: number | null; launched_at: string | null };
    leader: null | { mint: string; rank: number; launched_at: string; share: number; vol24: number; pool: string | null; trades_per_trader_24h: number | null };
    volume_reported_24h_usd: number;
    shares: { leader: number | null; trending: number | null; listed: number | null; unlisted: number | null };
    exit: { eligible: number; dormant: number; dormant_share: number | null; liquidity_gone: number };
  };
  listing: Listing;
  mints: MintView[];
}

/**
 * Turn the enumerated same-name mints into waves, the current wave's metrics and the listing state.
 * `now` decides whether the latest wave counts as current (a launch within recentDays).
 */
export function analyse(
  all: MintRecord[],
  trendingMint: string,
  platform: Map<string, string>,
  now: number,
): WaveAnalysis {
  const sorted = [...all]
    .filter((m) => m.launchedAt && m.launchedAt !== "9999" && Number.isFinite(toMs(m.launchedAt)))
    .sort((a, b) => toMs(a.launchedAt) - toMs(b.launchedAt) || a.mint.localeCompare(b.mint));
  const waves = splitWaves(sorted);
  const summaries: WaveSummary[] = waves.map((w) => ({
    start: w[0].launchedAt,
    end: w[w.length - 1].launchedAt,
    count: w.length,
    peak_hour: peakWindow(w.map((m) => toMs(m.launchedAt)), CFG.wave.burstWindowMin * 60_000),
  }));
  const last = waves[waves.length - 1];
  const isCurrent = last && now - toMs(last[last.length - 1].launchedAt) <= CFG.wave.recentDays * 86_400_000;
  const cur = isCurrent ? last : null;
  const curIdx = isCurrent ? waves.length - 1 : -1;
  const trendingRec = sorted.find((m) => m.mint === trendingMint);
  const trendingLaunchedAt = trendingRec?.launchedAt ?? null;

  const listedFlags = new Map(sorted.map((m) => [m.mint, isListed(m, platform)]));
  const rankOf = new Map(cur ? cur.map((m, i) => [m.mint, i + 1]) : []);
  const waveOf = new Map<string, number>();
  waves.forEach((w, i) => w.forEach((m) => waveOf.set(m.mint, i)));

  // Listing state
  const listedInWave = cur?.filter((m) => listedFlags.get(m.mint)!.listed) ?? [];
  const listedOlder = sorted.filter((m) => listedFlags.get(m.mint)!.listed && (!cur || waveOf.get(m.mint) !== curIdx));
  const waveVol = cur ? cur.reduce((s, m) => s + mintVolume(m), 0) : 0;
  let listing: Listing;
  const pick = (ms: MintRecord[]) => [...ms].sort((a, b) => mintVolume(b) - mintVolume(a))[0];
  if (listedInWave.length) {
    const m = pick(listedInWave);
    listing = mkListing("listed-in-wave", m, listedFlags.get(m.mint)!.platformMatch, waveVol ? mintVolume(m) / waveVol : null);
  } else if (listedOlder.length) {
    const m = pick(listedOlder);
    const v = mintVolume(m);
    const share = v + waveVol > 0 ? v / (v + waveVol) : 0;
    listing = mkListing(cur && share < CFG.listing.inactiveShare ? "listed-older-inactive" : "listed-older-active", m, listedFlags.get(m.mint)!.platformMatch, round(share, 4));
  } else {
    listing = { state: "no-listed-mint", mint: null, coin_id: null, launched_at: null, platform_match: null, gt_verified: null, holders: null, share_vs_wave: null };
  }

  const mints: MintView[] = sorted
    .filter((m) => rankOf.has(m.mint) || listedFlags.get(m.mint)!.listed || m.mint === trendingMint)
    .map((m) => ({
      mint: m.mint,
      launched_at: m.launchedAt,
      rank: rankOf.get(m.mint) ?? null,
      wave: waveOf.get(m.mint)!,
      dex: topPool(m)?.dex ?? null,
      vol24: Math.round(mintVolume(m)),
      reserve: Math.round(mintReserve(m)),
      listed: listedFlags.get(m.mint)!.listed,
      source: m.source,
    }));

  if (!cur) return { wave_context: "no-current-wave", trending_launched_at: trendingLaunchedAt, waves: summaries, current: null, listing, mints };

  const gaps = cur.slice(1).map((m, i) => (toMs(m.launchedAt) - toMs(cur[i].launchedAt)) / 1000);
  const leaderRec = waveVol > 0 ? pick(cur) : null;
  const tp = leaderRec ? topPool(leaderRec) : undefined;
  const share = (ms: MintRecord[]) => (waveVol > 0 ? round(ms.reduce((s, m) => s + mintVolume(m), 0) / waveVol, 4) : null);
  const waveContext: WaveContext = rankOf.has(trendingMint) ? "in-wave" : "older-trending-swarmed";

  const ageCut = now - CFG.exit.minAgeHours * 3_600_000;
  const eligible = cur.filter((m) => toMs(m.launchedAt) <= ageCut && m.pools.length);
  const dormant = eligible.filter((m) => mintVolume(m) < CFG.exit.dormantVolumeUsd);
  const gone = eligible.filter((m) => m.pools.every((p) => !BONDING_DEXES.has(p.dex ?? "")) && mintReserve(m) < CFG.exit.goneReserveUsd);

  return {
    wave_context: waveContext,
    trending_launched_at: trendingLaunchedAt,
    waves: summaries,
    current: {
      start: cur[0].launchedAt,
      end: cur[cur.length - 1].launchedAt,
      n: cur.length,
      peak_hour: summaries[curIdx].peak_hour,
      median_gap_s: median(gaps),
      first: { mint: cur[0].mint, launched_at: cur[0].launchedAt },
      trending: { mint: trendingMint, rank: rankOf.get(trendingMint) ?? null, launched_at: trendingRec?.launchedAt ?? null },
      leader: leaderRec
        ? {
            mint: leaderRec.mint,
            rank: rankOf.get(leaderRec.mint)!,
            launched_at: leaderRec.launchedAt,
            share: round(mintVolume(leaderRec) / waveVol, 4),
            vol24: Math.round(mintVolume(leaderRec)),
            pool: tp?.pool ?? null,
            trades_per_trader_24h: tp && tp.traders24 ? round(tp.tx24 / tp.traders24, 1) : null,
          }
        : null,
      volume_reported_24h_usd: Math.round(waveVol),
      shares: {
        leader: leaderRec ? share([leaderRec]) : null,
        trending: share(cur.filter((m) => m.mint === trendingMint)),
        listed: share(listedInWave),
        unlisted: share(cur.filter((m) => !listedFlags.get(m.mint)!.listed)),
      },
      exit: {
        eligible: eligible.length,
        dormant: dormant.length,
        dormant_share: eligible.length ? round(dormant.length / eligible.length, 3) : null,
        liquidity_gone: gone.length,
      },
    },
    listing,
    mints,
  };
}

function mkListing(state: ListingState, m: MintRecord, platformMatch: boolean | null, share: number | null): Listing {
  return { state, mint: m.mint, coin_id: m.cgId, launched_at: m.launchedAt, platform_match: platformMatch, gt_verified: null, holders: null, share_vs_wave: share };
}

/** Attach token facts (holders, gt_verified) gathered for the key mints. */
export function attachFacts(listing: Listing, facts: Map<string, TokenFacts | null>): Listing {
  if (!listing.mint) return listing;
  const f = facts.get(listing.mint);
  return { ...listing, gt_verified: f?.gtVerified ?? null, holders: f?.holders ?? null };
}
