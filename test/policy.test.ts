import { describe, expect, it } from "vitest";
import { analyse } from "../engine/waves.js";
import { facts, headline } from "../engine/copy.js";
import { policyViolation, tokenLabelWarning } from "../engine/policy.js";
import { mooncat } from "./helpers.js";

describe("language policy", () => {
  it("flags banned words but not token names", () => {
    expect(policyViolation("this one is a scam")).toBe("scam");
    expect(policyViolation("Real Cat launched 3rd", ["Real Cat"])).toBeNull();
    expect(policyViolation("Which one is real?")).toBe("real");
    expect(tokenLabelWarning("Wash Leader")).toBe("Wash");
    expect(tokenLabelWarning("Volume leader · 16 holders")).toBeNull();
  });
  it("generated copy for MOONCAT is neutral and specific", () => {
    const f = mooncat();
    const a = analyse(f.records, f.trending, f.platform, Date.parse(f.now));
    const ci = { label: "MOONCAT", floor: true, allTime: f.records.length, a, address: null, leaderHolders: 24 };
    const h = headline(ci);
    const fs = facts(ci);
    expect(h).toMatch(/^≥\d+ tokens named MOONCAT launched on Solana since/);
    expect(h).toContain("older token from Jun 2025");
    for (const s of [h, ...fs]) expect(policyViolation(s, ["MOONCAT"])).toBeNull();
    expect(fs.join(" ")).toContain("24 holders");
    expect(fs.join(" ")).toMatch(/swarmed before/);
  });
});
