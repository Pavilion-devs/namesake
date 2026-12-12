import { describe, expect, it } from "vitest";
import { isCovered, mergeIntervals, peakWindow, risingSwarms } from "../engine/sweep.js";
import { bundleRoot } from "../engine/anchor.js";

describe("sweep helpers", () => {
  it("peak window counts the busiest hour", () => {
    const h = 3_600_000;
    expect(peakWindow([0, 1, 2, h + 5, 3 * h, 3 * h + 1], h)).toBe(3);
  });
  it("merges and tests coverage intervals", () => {
    const m = mergeIntervals([{ from: "2026-12-12T01:00:00Z", to: "2026-12-12T02:00:00Z" }, { from: "2026-12-12T01:50:00Z", to: "2026-12-12T03:00:00Z" }]);
    expect(m).toEqual([{ from: "2026-12-12T01:00:00Z", to: "2026-12-12T03:00:00Z" }]);
    expect(isCovered("2026-12-12T02:30:00Z", m)).toBe(true);
    expect(isCovered("2026-12-12T04:00:00Z", m)).toBe(false);
  });
  it("rising swarms group the recent sweep by exact name", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    const idx = new Map(Array.from({ length: 12 }, (_, i) => [`m${i}`, { m: `m${i}`, n: "Freeze", s: "MAYHEM", t: `2026-12-12T1${i % 2}:0${i % 10}:00Z`, d: "pump-fun", p: `p${i}` }]));
    const r = risingSwarms(idx, now);
    expect(r[0]).toMatchObject({ name: "Freeze", count: 12 });
  });
  it("anchor root is independent of key order", () => {
    const a = bundleRoot({ v: 1, date: "2026-12-12", files: { a: "1", b: "2" } });
    const b = bundleRoot({ v: 1, date: "2026-12-12", files: { b: "2", a: "1" } });
    expect(a).toBe(b);
  });
});
