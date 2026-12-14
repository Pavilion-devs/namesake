import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import type { DailyPoint } from "../../../engine/aggregate.js";
import type { NameCensus } from "../../../engine/census.js";
import type { Snapshot } from "../../../engine/snapshot.js";
import type { DailyThread } from "../../../engine/thread.js";
import { isDisplaySafe, maskUnsafeText } from "../../../engine/redact.js";
import { norm, slugFor } from "../../../engine/normalize.js";

export type { DailyPoint, NameCensus, Snapshot, DailyThread };

export interface AnchorRecord {
  date: string;
  cluster: string;
  signer: string;
  signature: string;
  memo: string;
  root: string;
  bundle: {
    v: number;
    date: string;
    files: Record<string, string>;
  };
  explorer: string;
  anchored_at: string;
}

export interface IndexFile {
  started: string;
  daily: DailyPoint[];
  weekly?: {
    days: number;
    this_week: Record<string, number | null>;
    last_week: Record<string, number | null> | null;
  };
}

export interface RisingFile {
  at: string;
  window_hours: number;
  min_group: number;
  rising: {
    name: string;
    symbol: string;
    display_safe?: boolean;
    display_label?: string;
    count: number;
    first: string;
    last: string;
    per_hour_peak: number;
  }[];
}

export interface WaveRecord {
  slug: string;
  census: NameCensus;
  asOf: string;
  date: string;
  isLatestRun: boolean;
  displayLabel: string;
  displaySafe: boolean;
  history: { date: string; n: number; isFloor: boolean; peakHour: number }[];
}

export interface LookupEntry {
  kind: "census" | "rising" | "sweep";
  slug: string | null;
  name: string;
  symbol: string;
  label: string;
  count: number;
  isFloor: boolean;
  peakHour: number | null;
  listingState: string | null;
  washFlagged: boolean;
  hasLookalike: boolean;
  mints: string[];
  date: string;
}

const ROOT = resolve(process.cwd(), "..");
export const DATA_DIR = existsSync(join(process.cwd(), "data")) ? join(process.cwd(), "data") : join(ROOT, "data");

function readJson<T>(p: string, fallback: T): T {
  if (!existsSync(p)) return fallback;
  return JSON.parse(readFileSync(p, "utf8")) as T;
}

export function safeName(n: Pick<NameCensus, "name" | "symbol" | "label" | "display_safe" | "display_label">): {
  safe: boolean;
  label: string;
} {
  const safe = n.display_safe !== false && isDisplaySafe(n.name, n.symbol, n.label);
  return {
    safe,
    label: safe ? (n.display_label ?? n.label) : maskUnsafeText(n.label),
  };
}

export function fmtUsd(x: number): string {
  if (x >= 1e9) return `$${(x / 1e9).toFixed(2)}B`;
  if (x >= 1e6) return `$${(x / 1e6).toFixed(1)}M`;
  if (x >= 1e3) return `$${Math.round(x / 1e3)}K`;
  return `$${Math.round(x)}`;
}

export function fmtPct(x: number | null | undefined, dp = 0): string {
  if (x == null || !Number.isFinite(x)) return "—";
  return `${(x * 100).toFixed(dp)}%`;
}

export function fmtDateShort(iso: string): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const m = parseInt(iso.slice(5, 7), 10) - 1;
  const d = parseInt(iso.slice(8, 10), 10);
  return `${d} ${months[m] ?? ""}`;
}

export function fmtDateTime(iso: string): string {
  return `${fmtDateShort(iso)} · ${iso.slice(11, 16)} UTC`;
}

export function shortMint(m: string): string {
  if (m.length <= 12) return m;
  return `${m.slice(0, 4)}…${m.slice(-4)}`;
}

export function listingMeta(state: string): { label: string; short: string; tone: "lime" | "amber" | "neutral" } {
  switch (state) {
    case "listed-in-wave":
      return { label: "CoinGecko listed in wave", short: "Listed", tone: "lime" };
    case "listed-older-active":
      return { label: "Older CoinGecko listing (active)", short: "Older listed", tone: "lime" };
    case "listed-older-inactive":
      return { label: "Unrelated older listing", short: "Older (inactive)", tone: "amber" };
    default:
      return { label: "No CoinGecko listing", short: "Unlisted", tone: "neutral" };
  }
}

export function computeLivePoint(snap: Snapshot): DailyPoint {
  const date = snap.run.at.slice(0, 10);
  const fresh = snap.names.filter((n) => !n.trending.established);
  const olderSwarmed = snap.names.filter(
    (n) => (n.trending.established || n.wave_context === "older-trending-swarmed") && (n.current?.n ?? 0) >= 5,
  );
  const waves = fresh.filter((n) => n.current);
  const inWaveMulti = waves.filter((n) => n.current!.trending.rank != null && n.current!.n >= 2);
  const big = waves.filter((n) => n.current!.n >= 5);
  const led = waves.filter((n) => n.current!.leader && n.current!.n >= 2);
  const ledNoWash = led.filter((n) => !n.wash.flagged);
  const washLed = waves.filter((n) => n.wash.flagged && n.current!.leader);
  const vol = waves.reduce((s, n) => s + n.current!.volume_reported_24h_usd, 0);
  const unl = waves.reduce((s, n) => s + (n.current!.shares.unlisted ?? 0) * n.current!.volume_reported_24h_usd, 0);
  const washVol = washLed.reduce((s, n) => s + (n.current!.leader?.vol24 ?? 0), 0);
  const rate = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 1000 : null);
  const med = (xs: number[]) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const safeWaves = waves.filter((n) => safeName(n).safe);
  return {
    date,
    runs: 1,
    names_tracked: fresh.length,
    older_swarmed_count: olderSwarmed.length,
    swarm_rate: rate(big.length, fresh.length),
    median_wave_size: med(waves.map((n) => n.current!.n)),
    trending_not_first_rate: rate(inWaveMulti.filter((n) => n.current!.trending.rank! > 1).length, inWaveMulti.length),
    first_not_winner_rate: rate(led.filter((n) => n.current!.leader!.rank > 1).length, led.length),
    first_not_winner_no_wash_rate: rate(ledNoWash.filter((n) => n.current!.leader!.rank > 1).length, ledNoWash.length),
    median_leader_rank: med(led.map((n) => n.current!.leader!.rank)),
    wash_leader_rate: rate(washLed.length, waves.length),
    wash_leader_volume_share: rate(washVol, vol),
    unlisted_share: rate(unl, vol),
    lookalike_rate: rate(big.filter((n) => n.address?.exceeds_control).length, big.length),
    no_listed_rate: rate(waves.filter((n) => n.listing.state !== "listed-in-wave").length, waves.length),
    biggest: [...safeWaves]
      .sort((a, b) => b.current!.n - a.current!.n)
      .slice(0, 5)
      .map((n) => ({ slug: n.slug, label: safeName(n).label, n: n.current!.n, is_floor: n.counts.is_floor })),
  };
}

let cachedData: ReturnType<typeof buildSiteData> | null = null;

function buildSiteData() {
  const latest = readJson<Snapshot>(join(DATA_DIR, "latest.json"), {
    schema: 1,
    run: { at: "", finished_at: "", credits: 0, names_total: 0, names_done: 0, skipped: [], invalid_pools_skipped: 0 },
    attribution: "Data by CoinGecko API · On-chain data provided by GeckoTerminal",
    rising: [],
    names: [],
  });

  // Load every archived snapshot chronologically
  const censusRoot = join(DATA_DIR, "census");
  const allSnapshots: { date: string; hhmm: string; relPath: string; snap: Snapshot }[] = [];
  if (existsSync(censusRoot)) {
    const days = readdirSync(censusRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
      .map((d) => d.name)
      .sort();
    for (const day of days) {
      const files = readdirSync(join(censusRoot, day))
        .filter((f) => f.endsWith(".json"))
        .sort();
      for (const f of files) {
        const snap = readJson<Snapshot | null>(join(censusRoot, day, f), null);
        if (snap) allSnapshots.push({ date: day, hhmm: f.replace(".json", ""), relPath: `data/census/${day}/${f}`, snap });
      }
    }
  }

  // Latest snapshot per date
  const byDate = new Map<string, Snapshot>();
  for (const s of allSnapshots) byDate.set(s.date, s.snap);
  const dates = [...byDate.keys()].sort().reverse();

  // Track every unique slug across all archive snapshots (plus multi-day growth history!)
  const latestSlugs = new Set(latest.names.map((n) => n.slug));
  const waveMap = new Map<string, WaveRecord>();
  const historyMap = new Map<string, Map<string, { date: string; n: number; isFloor: boolean; peakHour: number }>>();

  for (const { date, snap } of allSnapshots) {
    for (const c of snap.names) {
      const { safe, label } = safeName(c);
      if (c.current) {
        let hm = historyMap.get(c.slug);
        if (!hm) historyMap.set(c.slug, (hm = new Map()));
        hm.set(date, { date, n: c.current.n, isFloor: c.counts.is_floor, peakHour: c.current.peak_hour });
      }
      waveMap.set(c.slug, {
        slug: c.slug,
        census: c,
        asOf: snap.run.at,
        date,
        isLatestRun: latestSlugs.has(c.slug) && date === latest.run.at.slice(0, 10),
        displayLabel: label,
        displaySafe: safe,
        history: [],
      });
    }
  }
  for (const [slug, rec] of waveMap) {
    const hm = historyMap.get(slug);
    rec.history = hm ? [...hm.values()].sort((a, b) => a.date.localeCompare(b.date)) : [];
  }

  // Most recent safe lookalike wave across archive (e.g. MOONCAT)
  const lookalikeWaves = [...waveMap.values()]
    .filter((w) => w.displaySafe && w.census.address?.exceeds_control)
    .sort((a, b) => b.asOf.localeCompare(a.asOf));

  // Index + live today preview
  const index = readJson<IndexFile>(join(DATA_DIR, "index.json"), { started: latest.run.at.slice(0, 10), daily: [] });
  const livePoint = computeLivePoint(latest);
  const dailySeries: (DailyPoint & { isLiveToday?: boolean })[] = [
    ...index.daily.filter((d) => d.date !== livePoint.date),
    { ...livePoint, isLiveToday: !index.daily.some((d) => d.date === livePoint.date) },
  ].sort((a, b) => a.date.localeCompare(b.date));

  // Anchors
  const anchorsDir = join(DATA_DIR, "anchors");
  const anchors: AnchorRecord[] = [];
  if (existsSync(anchorsDir)) {
    for (const f of readdirSync(anchorsDir).filter((x) => x.endsWith(".json")).sort().reverse()) {
      const a = readJson<AnchorRecord | null>(join(anchorsDir, f), null);
      if (a) anchors.push(a);
    }
  }

  // Threads
  const mediaDir = join(DATA_DIR, "media");
  const threads: DailyThread[] = [];
  if (existsSync(mediaDir)) {
    for (const d of readdirSync(mediaDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(e.name))
      .map((e) => e.name)
      .sort()
      .reverse()) {
      const t = readJson<DailyThread | null>(join(mediaDir, d, "thread.json"), null);
      if (t) threads.push(t);
    }
  }

  // Rising swarms
  const risingRaw = readJson<RisingFile>(join(DATA_DIR, "rising.json"), { at: latest.run.at, window_hours: 6, min_group: 10, rising: [] });
  const risingSafe = risingRaw.rising
    .map((r) => {
      const lbl = r.name.trim().toLowerCase() === r.symbol.trim().toLowerCase() ? r.name.trim() : `${r.name.trim()} ($${r.symbol.trim()})`;
      const safe = r.display_safe !== false && isDisplaySafe(r.name, r.symbol, lbl);
      return { ...r, display_safe: safe, display_label: safe ? (r.display_label ?? lbl) : maskUnsafeText(lbl) };
    })
    .filter((r) => r.display_safe);
  const risingHiddenCount = risingRaw.rising.length - risingSafe.length;

  // Sweep stats (for lookup index & coverage badge)
  const sweepState = readJson<{ newest: string | null; covered: { from: string; to: string }[]; lastRun: string | null }>(
    join(DATA_DIR, "state", "sweep.json"),
    { newest: null, covered: [], lastRun: null },
  );

  // Build compact client-side lookup index (all archived census waves + rising swarms + top sweep groups)
  const lookupEntries: LookupEntry[] = [];
  const seenKeys = new Set<string>();
  for (const w of [...waveMap.values()].sort((a, b) => (b.census.current?.n ?? 0) - (a.census.current?.n ?? 0))) {
    if (!w.displaySafe) continue;
    const key = `${norm(w.census.name)}|${norm(w.census.symbol)}`;
    seenKeys.add(key);
    lookupEntries.push({
      kind: "census",
      slug: w.slug,
      name: w.census.name,
      symbol: w.census.symbol,
      label: w.displayLabel,
      count: w.census.current?.n ?? w.census.counts.all_time,
      isFloor: w.census.counts.is_floor,
      peakHour: w.census.current?.peak_hour ?? null,
      listingState: w.census.listing.state,
      washFlagged: w.census.wash.flagged,
      hasLookalike: Boolean(w.census.address?.exceeds_control),
      mints: [
        w.census.trending.mint,
        w.census.current?.leader?.mint,
        w.census.listing.mint,
        ...(w.census.address?.groups.flatMap((g) => g.mints) ?? []),
        ...w.census.mints.slice(0, 40).map((m) => m.mint),
      ].filter((x, i, a): x is string => Boolean(x) && a.indexOf(x) === i),
      date: w.date,
    });
  }
  for (const r of risingSafe) {
    const key = `${norm(r.name)}|${norm(r.symbol)}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    lookupEntries.push({
      kind: "rising",
      slug: null,
      name: r.name,
      symbol: r.symbol,
      label: r.display_label,
      count: r.count,
      isFloor: true,
      peakHour: r.per_hour_peak,
      listingState: null,
      washFlagged: false,
      hasLookalike: false,
      mints: [],
      date: risingRaw.at.slice(0, 10),
    });
  }

  // Group recent rolling sweep shards for broader mint & ticker coverage (≥3 tokens, top 350 groups)
  let sweepTotalMints = 0;
  const idxDir = join(DATA_DIR, "index");
  if (existsSync(idxDir)) {
    const sweepGroups = new Map<string, { name: string; symbol: string; mints: string[]; latest: string }>();
    const mintSeen = new Set<string>();
    const idxDays = readdirSync(idxDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
      .map((d) => d.name)
      .sort()
      .slice(-3);
    for (const day of idxDays) {
      for (const f of readdirSync(join(idxDir, day)).filter((x) => x.endsWith(".ndjson.gz"))) {
        const text = gunzipSync(readFileSync(join(idxDir, day, f))).toString("utf8");
        for (const line of text.split("\n")) {
          if (!line) continue;
          const e = JSON.parse(line) as { m: string; n: string; s: string; t: string };
          if (mintSeen.has(e.m)) continue;
          mintSeen.add(e.m);
          const k = `${norm(e.n)}|${norm(e.s)}`;
          let g = sweepGroups.get(k);
          if (!g) sweepGroups.set(k, (g = { name: e.n, symbol: e.s, mints: [], latest: e.t }));
          g.mints.push(e.m);
          if (e.t > g.latest) g.latest = e.t;
        }
      }
    }
    sweepTotalMints = mintSeen.size;
    const extra = [...sweepGroups.entries()]
      .filter(([k, g]) => !seenKeys.has(k) && g.mints.length >= 3 && isDisplaySafe(g.name, g.symbol))
      .sort((a, b) => b[1].mints.length - a[1].mints.length)
      .slice(0, 350);
    for (const [, g] of extra) {
      const lbl = g.name.trim().toLowerCase() === g.symbol.trim().toLowerCase() ? g.name.trim() : `${g.name.trim()} ($${g.symbol.trim()})`;
      lookupEntries.push({
        kind: "sweep",
        slug: slugFor(g.name, g.symbol),
        name: g.name,
        symbol: g.symbol,
        label: lbl,
        count: g.mints.length,
        isFloor: true,
        peakHour: null,
        listingState: null,
        washFlagged: false,
        hasLookalike: false,
        mints: g.mints.slice(0, 20),
        date: g.latest.slice(0, 10),
      });
    }
  }

  return {
    latest,
    allSnapshots,
    byDate,
    dates,
    waveMap,
    allWaves: [...waveMap.values()].sort((a, b) => (b.census.current?.n ?? 0) - (a.census.current?.n ?? 0)),
    lookalikeWaves,
    index,
    livePoint,
    dailySeries,
    anchors,
    threads,
    risingRaw,
    risingSafe,
    risingHiddenCount,
    sweepState,
    sweepTotalMints,
    lookupEntries,
  };
}

export function getSiteData() {
  if (!cachedData) cachedData = buildSiteData();
  return cachedData;
}
