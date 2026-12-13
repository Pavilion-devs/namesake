import { join } from "node:path";
import { DATA } from "./config.js";
import type { NameCensus } from "./census.js";
import { isDisplaySafe } from "./redact.js";
import { snapshotsForDay } from "./snapshot.js";
import { median, readJson, round, writeJson } from "./util.js";

export interface DailyPoint {
  date: string;
  runs: number;
  names_tracked: number; // fresh (non-established) trending names with a full scan
  older_swarmed_count: number; // established/older trending names that still had ≥5 same-name tokens in the current wave
  swarm_rate: number | null; // share whose current wave has ≥5 same-name tokens
  median_wave_size: number | null;
  trending_not_first_rate: number | null; // share of fresh in-wave trending names where the trending mint launched >1st
  first_not_winner_rate: number | null; // share where the reported-volume leader was not the first launch
  first_not_winner_no_wash_rate: number | null; // same, excluding waves whose volume leader is wash-flagged
  median_leader_rank: number | null;
  wash_leader_rate: number | null; // share of fresh waves whose volume leader triggered the wash flag
  wash_leader_volume_share: number | null; // share of total fresh-wave reported volume sitting in wash-flagged leaders
  unlisted_share: number | null; // share of current-wave reported volume in tokens not listed on CoinGecko
  lookalike_rate: number | null; // share of waves (n≥5) with look-alike addresses exceeding control
  no_listed_rate: number | null; // share of waves with no CoinGecko-listed token in the wave
  biggest: { slug: string; label: string; n: number; is_floor: boolean }[];
}

/** Latest census per name across the day's runs. */
export function latestByName(day: string): NameCensus[] {
  const by = new Map<string, NameCensus>();
  for (const { snap } of snapshotsForDay(day)) for (const n of snap.names) by.set(n.slug, n);
  return [...by.values()];
}

export function dailyPoint(day: string, names: NameCensus[], runs: number): DailyPoint {
  const fresh = names.filter((n) => !n.trending.established);
  const olderSwarmed = names.filter((n) => (n.trending.established || n.wave_context === "older-trending-swarmed") && (n.current?.n ?? 0) >= 5);
  const waves = fresh.filter((n) => n.current);
  const inWaveMulti = waves.filter((n) => n.current!.trending.rank != null && n.current!.n >= 2);
  const big = waves.filter((n) => n.current!.n >= 5);
  const led = waves.filter((n) => n.current!.leader && n.current!.n >= 2);
  const ledNoWash = led.filter((n) => !n.wash.flagged);
  const washLed = waves.filter((n) => n.wash.flagged && n.current!.leader);
  const vol = waves.reduce((s, n) => s + n.current!.volume_reported_24h_usd, 0);
  const unl = waves.reduce((s, n) => s + (n.current!.shares.unlisted ?? 0) * n.current!.volume_reported_24h_usd, 0);
  const washVol = washLed.reduce((s, n) => s + (n.current!.leader?.vol24 ?? 0), 0);
  const rate = (num: number, den: number) => (den ? round(num / den, 3) : null);
  const safeWaves = waves.filter((n) => n.display_safe !== false && isDisplaySafe(n.name, n.symbol, n.label));
  return {
    date: day,
    runs,
    names_tracked: fresh.length,
    older_swarmed_count: olderSwarmed.length,
    swarm_rate: rate(big.length, fresh.length),
    median_wave_size: median(waves.map((n) => n.current!.n)),
    trending_not_first_rate: rate(inWaveMulti.filter((n) => n.current!.trending.rank! > 1).length, inWaveMulti.length),
    first_not_winner_rate: rate(led.filter((n) => n.current!.leader!.rank > 1).length, led.length),
    first_not_winner_no_wash_rate: rate(ledNoWash.filter((n) => n.current!.leader!.rank > 1).length, ledNoWash.length),
    median_leader_rank: median(led.map((n) => n.current!.leader!.rank)),
    wash_leader_rate: rate(washLed.length, waves.length),
    wash_leader_volume_share: rate(washVol, vol),
    unlisted_share: rate(unl, vol),
    lookalike_rate: rate(big.filter((n) => n.address?.exceeds_control).length, big.length),
    no_listed_rate: rate(waves.filter((n) => n.listing.state !== "listed-in-wave").length, waves.length),
    biggest: [...safeWaves]
      .sort((a, b) => b.current!.n - a.current!.n)
      .slice(0, 5)
      .map((n) => ({ slug: n.slug, label: n.display_label ?? n.label, n: n.current!.n, is_floor: n.counts.is_floor })),
  };
}

export function writeDaily(day: string): DailyPoint {
  const runs = snapshotsForDay(day).length;
  const point = dailyPoint(day, latestByName(day), runs);
  writeJson(join(DATA, "daily", `${day}.json`), point);

  const idxFile = join(DATA, "index.json");
  const idx = readJson<{ started: string; daily: DailyPoint[] }>(idxFile, { started: day, daily: [] });
  idx.daily = [...idx.daily.filter((p) => p.date !== day), point].sort((a, b) => a.date.localeCompare(b.date));
  idx.started = idx.daily[0].date;
  const keys = [
    "swarm_rate",
    "median_wave_size",
    "trending_not_first_rate",
    "first_not_winner_rate",
    "first_not_winner_no_wash_rate",
    "wash_leader_rate",
    "unlisted_share",
    "lookalike_rate",
    "no_listed_rate",
  ] as const;
  const avg = (pts: DailyPoint[]) =>
    Object.fromEntries(keys.map((k) => {
      const xs = pts.map((p) => p[k]).filter((x): x is number => x != null);
      return [k, xs.length ? round(xs.reduce((s, x) => s + x, 0) / xs.length, 3) : null];
    }));
  const last7 = idx.daily.slice(-7);
  const prev7 = idx.daily.slice(-14, -7);
  writeJson(idxFile, { ...idx, weekly: { days: last7.length, this_week: avg(last7), last_week: prev7.length ? avg(prev7) : null } });
  return point;
}
