import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { DailyPoint } from "./aggregate.js";
import { latestByName } from "./aggregate.js";
import type { NameCensus } from "./census.js";
import { DATA } from "./config.js";
import { assertNeutral } from "./policy.js";
import { isDisplaySafe } from "./redact.js";
import { ATTRIBUTION, snapshotsForDay } from "./snapshot.js";
import { isoNow, readJson, writeJson } from "./util.js";

export interface DailyThread {
  date: string;
  generated_at: string;
  attribution: string;
  tweets: string[];
  x_intent_url: string;
  anchor_explorer: string | null;
}

const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)}%`);

/**
 * Build a 5-tweet daily thread strictly from templates + derived numbers (zero LLM wording).
 * Every tweet is checked by `assertNeutral` and excludes `display_safe === false` names.
 */
export function buildDailyThread(
  day: string,
  point: DailyPoint,
  names: NameCensus[],
  opts: { siteUrl?: string; anchorExplorer?: string | null; risingTop?: { display_label: string; display_safe: boolean; count: number; per_hour_peak: number }[] } = {},
): DailyThread {
  const siteUrl = (opts.siteUrl ?? process.env.NAMESAKE_SITE_URL ?? "https://github.com/Pavilion-devs/namesake").replace(/\/$/, "");
  const safeFresh = names.filter(
    (n) => !n.trending.established && n.current && n.display_safe !== false && isDisplaySafe(n.name, n.symbol, n.label),
  );
  const byN = [...safeFresh].sort((a, b) => b.current!.n - a.current!.n);
  const lookalikeWave = byN.find((n) => n.address?.exceeds_control) ?? null;
  const hero = lookalikeWave ?? byN[0] ?? null;

  const maskNames = safeFresh.flatMap((n) => [n.name, n.symbol, n.label, n.display_label ?? ""]);
  const tweets: string[] = [];

  if (hero) {
    const burst = hero.current!.peak_hour > 1 ? ` ${hero.current!.peak_hour} launched within a single hour.` : "";
    tweets.push(`Solana Namesake Census (${day}):\n\n${hero.headline}${burst}\n\n${hero.method_note}`);
  } else {
    tweets.push(`Solana Namesake Census (${day}): ${point.names_tracked} fresh trending names tracked.`);
  }

  const lines2 = [
    `Across ${point.names_tracked} fresh trending Solana names on ${day}:`,
    `• ${pct(point.swarm_rate)} had ≥5 same-name tokens (median wave: ${point.median_wave_size ?? "—"})`,
    point.trending_not_first_rate != null ? `• ${pct(point.trending_not_first_rate)} of trending tokens were NOT the 1st to launch` : null,
    point.first_not_winner_no_wash_rate != null
      ? `• ${pct(point.first_not_winner_no_wash_rate)} of non-flagged volume leaders launched >1st`
      : point.first_not_winner_rate != null
        ? `• ${pct(point.first_not_winner_rate)} of waves saw a later launch lead reported volume (median rank: ${point.median_leader_rank ?? "—"})`
        : null,
    point.wash_leader_rate != null
      ? `• ${pct(point.wash_leader_rate)} had a ≤50-holder token leading reported volume (${pct(point.wash_leader_volume_share)} of wave vol)`
      : null,
  ].filter(Boolean);
  tweets.push(lines2.join("\n"));

  if (lookalikeWave && lookalikeWave.address) {
    const label = lookalikeWave.display_label ?? lookalikeWave.label;
    const addr = lookalikeWave.address;
    const top = addr.groups.find((g) => g.kind === "prefix+suffix") ?? addr.groups[0];
    const pat = top ? `${top.prefix ?? "…"}…${top.suffix ?? ""}`.replace(/…$/, "…") : "look-alike";
    const ctrl = addr.control;
    const hostLine = lookalikeWave.solana_forensics?.shared_metadata_hosts[0];
    const extra =
      hostLine && hostLine.count >= 3
        ? `\nOn Solana mainnet, ${hostLine.count} of ${lookalikeWave.solana_forensics!.mints_checked} inspected mints share metadata host ${hostLine.host}.`
        : "";
    const draws = ctrl.draws ?? 1;
    const ctrlText =
      draws > 1
        ? `avg ${ctrl.similar_mints} across ${draws} random samples of unrelated launches${ctrl.p_value != null ? `, p=${ctrl.p_value}` : ""}`
        : `${ctrl.similar_mints} in a same-size sample of unrelated launches`;
    tweets.push(
      `Address-similarity signal in ${label}:\n${top?.mints.length ?? 0} tokens share ${pat}; ${addr.similar_mints} in all match another wave mint (${ctrlText}).${extra}`,
    );
  } else {
    const safeRising = (opts.risingTop ?? []).filter((r) => r.display_safe).slice(0, 3);
    for (const r of safeRising) maskNames.push(r.display_label);
    if (safeRising.length) {
      const list = safeRising.map((r) => `• ${r.display_label}: ${r.count} launches (${r.per_hour_peak}/hr peak)`).join("\n");
      tweets.push(`Forming right now in the hourly new-pool sweep (before trending):\n${list}`);
    } else {
      tweets.push(`Look-alike address scan (${day}): ${pct(point.lookalike_rate)} of waves (≥5 tokens) exceeded the random-launch control sample.`);
    }
  }

  const top3 = byN
    .slice(0, 3)
    .map((n, i) => `${i + 1}. ${n.display_label ?? n.label}: ${n.counts.is_floor ? "≥" : ""}${n.current!.n}`)
    .join("\n");
  tweets.push(
    `Listing gap on ${day}:\n• ${pct(point.no_listed_rate)} of fresh waves had no CoinGecko-listed mint in the wave\n• ${pct(point.unlisted_share)} of reported wave volume sat in unlisted tokens\n\nLargest waves:\n${top3 || "—"}`,
  );

  const anchorLine = opts.anchorExplorer ? `\nAnchored on Solana: ${opts.anchorExplorer}` : "";
  tweets.push(`Every count is a floor with search depth and hourly-sweep overlap published.\n\nFull census: ${siteUrl}${anchorLine}\n\n${ATTRIBUTION}`);

  assertNeutral(tweets, maskNames);

  const xIntentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweets[0])}`;
  return {
    date: day,
    generated_at: isoNow(),
    attribution: ATTRIBUTION,
    tweets,
    x_intent_url: xIntentUrl,
    anchor_explorer: opts.anchorExplorer ?? null,
  };
}

export function writeThread(day: string): DailyThread {
  const point = readJson<DailyPoint | null>(join(DATA, "daily", `${day}.json`), null);
  if (!point) throw new Error(`no daily point for ${day} (run npm run daily first)`);
  const names = latestByName(day);
  const snaps = snapshotsForDay(day);
  const lastSnap = snaps[snaps.length - 1]?.snap;
  const anchor = readJson<{ explorer?: string } | null>(join(DATA, "anchors", `${day}.json`), null);
  const risingTop = (lastSnap?.rising ?? []).map((r) => ({
    display_label: r.display_label ?? `${r.name} ($${r.symbol})`,
    display_safe: r.display_safe ?? isDisplaySafe(r.name, r.symbol),
    count: r.count,
    per_hour_peak: r.per_hour_peak,
  }));
  const thread = buildDailyThread(day, point, names, { anchorExplorer: anchor?.explorer ?? null, risingTop });
  const jsonPath = join(DATA, "media", day, "thread.json");
  const txtPath = join(DATA, "media", day, "thread.txt");
  writeJson(jsonPath, thread);
  mkdirSync(dirname(txtPath), { recursive: true });
  writeFileSync(
    txtPath,
    thread.tweets.map((t, i) => `--- ${i + 1}/${thread.tweets.length} ---\n${t}`).join("\n\n") + `\n\nX intent: ${thread.x_intent_url}\n`,
  );
  return thread;
}
