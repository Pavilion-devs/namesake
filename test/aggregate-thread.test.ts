import { describe, expect, it } from "vitest";
import { dailyPoint } from "../engine/aggregate.js";
import type { NameCensus } from "../engine/census.js";
import { policyViolation } from "../engine/policy.js";
import { buildDailyThread } from "../engine/thread.js";

function makeName(over: Partial<NameCensus> = {}): NameCensus {
  return {
    slug: "mooncat",
    name: "MOONCAT",
    symbol: "MOONCAT",
    label: "MOONCAT",
    display_safe: true,
    display_label: "MOONCAT",
    wave_context: "in-wave",
    headline: "296 tokens named MOONCAT launched on Solana since 6 Dec. The only MOONCAT listed on CoinGecko is an older token from Jun 2025 with little trading.",
    facts: ["88 of them launched within a single hour."],
    method_note: "Search pages read: 34 · agreement with the hourly sweep: 100%. Volume is as reported and may include wash trading.",
    trending: { rank: 1, mint: "T1", mints: ["T1"], first_trended_at: "2026-12-12T10:00:00Z", established: false },
    counts: { all_time: 471, current_wave: 296, is_floor: false, same_ticker: 5, related: 2 },
    waves: [{ start: "2026-12-06T00:00:00Z", end: "2026-12-12T12:00:00Z", count: 296, peak_hour: 88 }],
    current: {
      start: "2026-12-06T00:00:00Z",
      end: "2026-12-12T12:00:00Z",
      n: 296,
      peak_hour: 88,
      median_gap_s: 65,
      first: { mint: "F1", launched_at: "2026-12-06T00:00:00Z" },
      trending: { mint: "T1", rank: 9, launched_at: "2026-12-11T01:01:37Z" },
      leader: { mint: "L1", rank: 278, launched_at: "2026-12-11T23:32:43Z", share: 0.58, vol24: 8_800_000, pool: "P1", trades_per_trader_24h: 9 },
      volume_reported_24h_usd: 15_000_000,
      shares: { leader: 0.58, trending: 0.05, listed: 0, unlisted: 1 },
      exit: { eligible: 200, dormant: 190, dormant_share: 0.95, liquidity_gone: 20 },
    },
    listing: { state: "listed-older-inactive", mint: "OLD", coin_id: "mooncat", launched_at: "2025-06-28T00:00:00Z", platform_match: true, gt_verified: true, holders: 3747, share_vs_wave: 0 },
    address: {
      groups: [{ kind: "prefix+suffix", prefix: "4Hn2", suffix: "xP7a", mints: ["4Hn2aaaxP7a", "4Hn2bbbxP7a", "4Hn2cccxP7a", "4Hn2dddxP7a"], echoes: [] }],
      similar_mints: 13,
      similar_share: 0.0439,
      exceeds_control: true,
      control: { n: 296, draws: 50, similar_mints: 0, max_similar: 0, p_value: 0.0196, sample_from: "unrelated mints from the hourly sweep" },
      vanity_suffixes_excluded: 9,
      vanity_prefixes_excluded: ["28", "28j"],
    },
    wash: { leader_holders: 23, leader_trades_per_trader_24h: 9, flagged: true, reason: "over $1M reported volume with 23 holders" },
    enumeration: { queries: [{ query: "MOONCAT", pages: 34, stop: "no_new_same_name" }], pages: 34, depth: "full", overlap: { search: 10, sweep: 10, both: 10, ratio: 1 }, budget_hit: false },
    mints: [],
    ...over,
  };
}

describe("daily aggregate and thread generator", () => {
  it("separates wash-flagged leaders from non-wash leaders and hides unsafe names from biggest", () => {
    const washWave = makeName();
    const cleanWave = makeName({
      slug: "trump-accounts-ta",
      name: "Trump Accounts",
      symbol: "TA",
      label: "Trump Accounts ($TA)",
      display_label: "Trump Accounts ($TA)",
      current: { ...washWave.current!, n: 107, trending: { mint: "T2", rank: 6, launched_at: "2026-12-11T00:00:00Z" }, leader: { mint: "T2", rank: 6, launched_at: "2026-12-11T00:00:00Z", share: 0.4, vol24: 5_000_000, pool: "P2", trades_per_trader_24h: 4 }, volume_reported_24h_usd: 15_000_000 },
      address: null,
      wash: { leader_holders: 3186, leader_trades_per_trader_24h: 4, flagged: false, reason: null },
    });
    const unsafeWave = makeName({
      slug: "unsafe-test",
      name: "Nigga Its Over",
      symbol: "NIO",
      label: "Nigga Its Over ($NIO)",
      display_safe: false,
      display_label: "N***a Its Over ($NIO)",
      current: { ...washWave.current!, n: 500 },
      address: null,
      wash: { leader_holders: 100, leader_trades_per_trader_24h: 2, flagged: false, reason: null },
    });

    const pt = dailyPoint("2026-12-12", [washWave, cleanWave, unsafeWave], 1);
    expect(pt.names_tracked).toBe(3);
    expect(pt.trending_not_first_rate).toBe(1);
    expect(pt.first_not_winner_no_wash_rate).toBe(1);
    expect(pt.wash_leader_rate).toBeCloseTo(0.333, 2);
    expect(pt.biggest.map((b) => b.slug)).toEqual(["mooncat", "trump-accounts-ta"]); // unsafeWave excluded from display top-5

    const thread = buildDailyThread("2026-12-12", pt, [washWave, cleanWave, unsafeWave], {
      anchorExplorer: "https://solscan.io/tx/abc?cluster=devnet",
    });
    expect(thread.tweets.length).toBe(5);
    expect(thread.tweets.join("\n")).not.toContain("Nigga");
    expect(thread.tweets.join("\n")).toContain("Data by CoinGecko API");
    expect(thread.tweets.join("\n")).toContain("4Hn2…xP7a");
    expect(thread.x_intent_url).toMatch(/^https:\/\/x\.com\/intent\/tweet\?text=/);
    for (const tw of thread.tweets) expect(policyViolation(tw, ["MOONCAT", "Trump Accounts", "TA", "Trump Accounts ($TA)"])).toBeNull();
  });
});
