import { describe, expect, it } from "vitest";
import { analyse, splitWaves } from "../engine/waves.js";
import { mooncat, rec } from "./helpers.js";

describe("waves on the MOONCAT Day-0 census", () => {
  const f = mooncat();
  const a = analyse(f.records, f.trending, f.platform, Date.parse(f.now));

  it("splits the May 2026 wave from the December wave", () => {
    expect(a.waves.length).toBeGreaterThan(2);
    expect(a.waves.some((w) => w.start.startsWith("2026-05") && w.count > 100)).toBe(true);
    expect(a.current!.start >= "2026-12-01").toBe(true);
  });
  it("finds the burst, trending rank and a late volume leader", () => {
    expect(a.current!.n).toBeGreaterThanOrEqual(290);
    expect(a.current!.peak_hour).toBeGreaterThanOrEqual(80);
    expect(a.current!.trending.rank).toBeGreaterThan(1);
    expect(a.current!.leader!.rank).toBeGreaterThan(100);
    expect(a.current!.leader!.share).toBeGreaterThan(0.5);
  });
  it("labels the 2025 listed MOONCAT as an older, inactive namesake", () => {
    expect(a.listing.state).toBe("listed-older-inactive");
    expect(a.listing.coin_id).toBe("mooncat");
    expect(a.listing.platform_match).toBe(true);
  });
});

describe("listing states", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  const plat = new Map([["x-listed", "L1"]]);
  it("listed-in-wave", () => {
    const a = analyse([rec("A", "2026-12-11T00:00:00Z", 100), rec("L1", "2026-12-11T01:00:00Z", 50, "x-listed")], "A", plat, now);
    expect(a.listing.state).toBe("listed-in-wave");
    expect(a.wave_context).toBe("in-wave");
  });
  it("listed-older-active when the older listed token still trades", () => {
    const a = analyse([rec("L1", "2026-02-01T00:00:00Z", 5_000_000, "x-listed"), rec("A", "2026-12-11T00:00:00Z", 100)], "L1", plat, now);
    expect(a.listing.state).toBe("listed-older-active");
    expect(a.wave_context).toBe("older-trending-swarmed");
    expect(a.trending_launched_at).toBe("2026-02-01T00:00:00Z");
    expect(a.current!.trending.rank).toBeNull();
  });
  it("no-listed-mint, and a cg id pointing at another address does not count", () => {
    const a = analyse([rec("A", "2026-12-11T00:00:00Z", 100), rec("B", "2026-12-11T00:01:00Z", 100, "x-listed")], "A", plat, now);
    expect(a.listing.state).toBe("no-listed-mint");
  });
  it("no current wave when the last launch is older than 7 days", () => {
    const a = analyse([rec("A", "2026-11-01T00:00:00Z", 100)], "A", plat, now);
    expect(a.current).toBeNull();
    expect(a.wave_context).toBe("no-current-wave");
  });
  it("splits on pauses longer than 7 days only", () => {
    const w = splitWaves([rec("A", "2026-12-01T00:00:00Z"), rec("B", "2026-12-07T00:00:00Z"), rec("C", "2026-12-15T00:00:01Z")]);
    expect(w.map((x) => x.length)).toEqual([2, 1]);
  });
});
