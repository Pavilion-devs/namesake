import { describe, expect, it } from "vitest";
import { addressAnalysis, similarGroups } from "../engine/address.js";
import { mooncat } from "./helpers.js";

const vanity = new Set(["pump", "bonk", "moon", "BAGS", "ETCH"]);

describe("address similarity", () => {
  it("finds the 4Hn2…xP7a trio in the MOONCAT wave", () => {
    const f = mooncat();
    const wave = f.records.filter((m: any) => m.launchedAt >= "2026-12-06").map((m: any) => m.mint);
    const g = similarGroups(wave, vanity);
    const trio = g.find((x) => x.kind === "prefix+suffix" && x.prefix?.toLowerCase() === "4hn2");
    expect(trio).toBeTruthy();
    expect(trio!.mints.length).toBeGreaterThanOrEqual(3);
  });
  it("ignores launchpad vanity suffixes", () => {
    const g = similarGroups(["AAAA111pump", "BBBB222pump", "CCCC333pump"], vanity);
    expect(g).toEqual([]);
  });
  it("tags groups that echo a notable mint", () => {
    const g = similarGroups(["4Hn2aaaxP7a", "4hn2bbbxp7a"], vanity, { trending: "4HN2zzzXP7A" });
    expect(g[0].echoes).toEqual(["trending"]);
  });
  it("captures a single extra mint matching a prefix+suffix group instead of dropping it", () => {
    const g = similarGroups(
      ["4Hn2aaaxP7a", "4Hn2bbbxP7a", "4Hn2cccxP7a", "4Hn2dddZZZZ", "AAAAeeexP7a"],
      vanity,
    );
    const similar = new Set(g.flatMap((x) => x.mints));
    expect(similar.size).toBe(5);
    expect(g.find((x) => x.kind === "prefix")?.extends_full).toBe(true);
    expect(g.find((x) => x.kind === "suffix")?.extends_full).toBe(true);
  });
  it("bootstrap control is deterministic and computes p-value", () => {
    const pool = Array.from({ length: 200 }, (_, i) => `${(100000 + i * 7919).toString(36)}mid${(100000 + i * 104729).toString(36)}`);
    const a = addressAnalysis(["4Hn2aaaxP7a", "4Hn2bbbxP7a"], vanity, {}, pool, "seed");
    const b = addressAnalysis(["4Hn2aaaxP7a", "4Hn2bbbxP7a"], vanity, {}, pool, "seed");
    expect(a.control).toEqual(b.control);
    expect(a.control.draws).toBe(50);
    expect(a.similar_mints).toBe(2);
    expect(a.exceeds_control).toBe(false); // 2 look-alikes is below the reporting bar
    const strong = addressAnalysis(["4Hn2aaaxP7a", "4Hn2bbbxP7a", "4Hn2cccxP7a", "4Hn2dddxP7a"], vanity, {}, pool, "seed");
    expect(strong.exceeds_control).toBe(true);
    expect(strong.control.p_value).toBeLessThanOrEqual(0.05);
  });
});

describe("vanity prefixes", () => {
  it("ignore prefix matches from a known grinder prefix", () => {
    const g = similarGroups(["28jAAAA1x", "28jAbbb2y", "4Hn2aaaxP7a", "4Hn2bbbxP7a"], new Set(["pump"]), {}, new Set(["28j"]));
    expect(g.map((x) => x.prefix)).toEqual(["4Hn2"]);
  });
});
