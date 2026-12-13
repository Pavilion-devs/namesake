import { CFG } from "./config.js";
import { CoinGecko } from "./client.js";
import { addressAnalysis, AddressResult } from "./address.js";
import { enumerate, Enumeration } from "./enumerate.js";
import { poolsMulti, TokenFacts, tokenFacts } from "./enrich.js";
import { headline, facts, METHOD_NOTE } from "./copy.js";
import { assertNeutral } from "./policy.js";
import { displaySafety } from "./redact.js";
import { slugFor } from "./normalize.js";
import { inspectMintsOnChain, WaveSolanaForensics } from "./solana-forensics.js";
import type { IndexEntry, Interval } from "./sweep.js";
import type { Trigger } from "./trigger.js";
import { analyse, attachFacts, WaveAnalysis, WaveContext } from "./waves.js";
import { round, toMs } from "./util.js";

export interface NameCensus {
  slug: string;
  name: string;
  symbol: string;
  label: string;
  display_safe?: boolean;
  display_label?: string;
  wave_context?: WaveContext;
  headline: string;
  facts: string[];
  method_note: string;
  trending: { rank: number; mint: string; mints: string[]; first_trended_at: string; established: boolean };
  counts: { all_time: number; current_wave: number; is_floor: boolean; same_ticker: number; related: number };
  waves: WaveAnalysis["waves"];
  current: WaveAnalysis["current"];
  listing: WaveAnalysis["listing"];
  address: AddressResult | null;
  solana_forensics?: WaveSolanaForensics | null;
  wash: { leader_holders: number | null; leader_trades_per_trader_24h: number | null; flagged: boolean; reason: string | null };
  enumeration: { queries: Enumeration["queries"]; pages: number; depth: "full" | "shallow"; overlap: Omit<Enumeration["overlap"], "window">; budget_hit: boolean };
  mints: WaveAnalysis["mints"];
}

export const labelFor = (name: string, symbol: string) =>
  name.trim().toLowerCase() === symbol.trim().toLowerCase() ? name.trim() : `${name.trim()} ($${symbol.trim()})`;

export interface CensusContext {
  cg: CoinGecko;
  now: string;
  groups: Map<string, IndexEntry[]>;
  covered: Interval[];
  vanity: Set<string>;
  vanityPrefixes: Set<string>;
  controlPool: string[]; // all sweep mints (sampled per name, excluding that name)
  platform: Map<string, string>;
  /** Set false to skip mainnet RPC forensics (e.g. --fixtures / offline tests). */
  solanaRpc?: boolean;
}

export async function censusOne(ctx: CensusContext, t: Trigger): Promise<NameCensus> {
  const { cg, now } = ctx;
  const sweepGroup = ctx.groups.get(t.key) ?? [];
  const depth = t.established ? "shallow" : "full";
  const en = await enumerate(cg, t, sweepGroup, ctx.covered, { pageCap: t.established ? CFG.search.shallowPageCap : CFG.search.pageCap });

  // Pools for mints only the sweep saw.
  const sweepOnly = [...en.mints.values()].filter((m) => !m.pools.length);
  const poolAddr = new Map(sweepGroup.map((e) => [e.m, e.p]));
  if (sweepOnly.length) {
    const rows = await poolsMulti(cg, sweepOnly.map((m) => poolAddr.get(m.mint)!).filter(Boolean));
    for (const r of rows) {
      const m = en.mints.get(r.mint);
      if (m && !m.pools.some((p) => p.pool === r.pool)) {
        m.pools.push(r);
        m.cgId ??= r.cgId;
      }
    }
  }

  const all = [...en.mints.values()];
  const nowMs = toMs(now);
  const a = analyse(all, t.topMint, ctx.platform, nowMs);

  // Re-evaluate `established` using the trending mint's true earliest launch time across all pools.
  const minAge = CFG.established.minAgeDays * 86_400_000;
  const trendingListed = Boolean(t.cgId) || a.listing.mint === t.topMint;
  const established =
    t.established || (trendingListed && !!a.trending_launched_at && nowMs - toMs(a.trending_launched_at) > minAge);

  // Token facts for the few mints a card talks about.
  const keyMints = [...new Set([a.current?.leader?.mint, t.topMint, a.listing.mint].filter(Boolean) as string[])];
  const facts_ = new Map<string, TokenFacts | null>();
  for (const m of keyMints) facts_.set(m, await tokenFacts(cg, m));
  a.listing = attachFacts(a.listing, facts_);

  let address: AddressResult | null = null;
  if (a.current && a.current.n >= 2) {
    const waveMints = a.mints.filter((m) => m.rank != null).map((m) => m.mint);
    const exclude = new Set(all.map((m) => m.mint));
    address = addressAnalysis(
      waveMints,
      ctx.vanity,
      { trending: t.topMint, leader: a.current.leader?.mint, listed: a.listing.mint ?? undefined, first: a.current.first.mint },
      ctx.controlPool.filter((m) => !exclude.has(m)),
      `${now.slice(0, 10)}:${t.key}`,
      ctx.vanityPrefixes,
    );
  }

  // Native Solana RPC forensics (Token-2022 TLV / Metaplex metadata URIs + authority flags)
  // Run on waves with look-alike address findings or large fresh waves (≥50 mints) for key mints.
  let solanaForensics: WaveSolanaForensics | null = null;
  if (ctx.solanaRpc !== false && a.current) {
    const inspectList = address?.exceeds_control
      ? [...new Set([...address.groups.flatMap((g) => g.mints), ...keyMints])]
      : !established && a.current.n >= 50
        ? keyMints
        : [];
    if (inspectList.length) solanaForensics = await inspectMintsOnChain(inspectList);
  }

  const naturalStop = en.queries.every((q) => q.stop === "no_new_same_name" || q.stop === "empty_page");
  const agreed = en.overlap.ratio != null && en.overlap.ratio >= CFG.floor.minOverlap && en.overlap.both >= CFG.floor.minOverlapSample;
  const isFloor = !naturalStop || !agreed || depth === "shallow";

  const leaderFacts = a.current?.leader ? facts_.get(a.current.leader.mint) ?? null : null;
  const lh = leaderFacts?.holders ?? null;
  const tpt = a.current?.leader?.trades_per_trader_24h ?? null;
  const fewHolders = lh != null && lh <= CFG.wash.maxHoldersForFlag && (a.current?.leader?.vol24 ?? 0) >= CFG.wash.minVolumeForFlag;
  const churn = tpt != null && tpt >= CFG.wash.tradesPerTraderFlag;
  const wash = {
    leader_holders: lh,
    leader_trades_per_trader_24h: tpt,
    flagged: fewHolders || churn,
    reason: fewHolders ? `over $1M reported volume with ${lh} holders` : churn ? `${tpt} trades per unique trader in 24h` : null,
  };

  const label = labelFor(t.name, t.symbol);
  const safety = displaySafety(t.name, t.symbol, label);
  const pages = en.queries.reduce((s, q) => s + q.pages, 0);
  const ci = { label, floor: isFloor, allTime: all.length, a, address, leaderHolders: lh };
  const h = headline(ci);
  const f = facts(ci);
  if (solanaForensics && address?.exceeds_control && solanaForensics.shared_metadata_hosts.length) {
    const topHost = solanaForensics.shared_metadata_hosts[0];
    if (topHost.count >= 3) {
      f.push(`On Solana mainnet, ${topHost.count} of ${solanaForensics.mints_checked} inspected wave mints point to metadata on ${topHost.host}.`);
    }
  }
  const note = METHOD_NOTE(isFloor, pages, en.overlap.ratio == null ? null : round(en.overlap.ratio, 3));
  assertNeutral([h, ...f, note], [t.name, t.symbol, label, safety.display_label]);

  const { window: _w, ...overlap } = en.overlap;
  return {
    slug: slugFor(t.name, t.symbol),
    name: t.name,
    symbol: t.symbol,
    label,
    ...safety,
    wave_context: a.wave_context,
    headline: h,
    facts: f,
    method_note: note,
    trending: { rank: t.rank, mint: t.topMint, mints: t.mints, first_trended_at: t.firstTrendedAt, established },
    counts: { all_time: all.length, current_wave: a.current?.n ?? 0, is_floor: isFloor, same_ticker: en.sameTicker, related: en.related },
    waves: a.waves,
    current: a.current,
    listing: a.listing,
    address,
    solana_forensics: solanaForensics,
    wash,
    enumeration: { queries: en.queries, pages, depth, overlap: { ...overlap, ratio: overlap.ratio == null ? null : round(overlap.ratio, 3) }, budget_hit: en.budgetHit },
    mints: a.mints,
  };
}
