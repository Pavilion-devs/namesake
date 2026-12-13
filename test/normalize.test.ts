import { describe, expect, it } from "vitest";
import { nameKey, norm, slugFor, tier } from "../engine/normalize.js";

describe("normalize", () => {
  it("folds case, width, zero-width and spacing", () => {
    expect(norm("  ＭＯＯＮ​CAT  ")).toBe("mooncat");
    expect(norm("Fomo   Cat")).toBe("fomo cat");
    expect(nameKey("MOONCAT", "MOONCAT")).toBe(nameKey("mooncat", "MoonCat"));
  });
  it("tiers: same name+ticker, same ticker, related", () => {
    const t = { name: "Punch", symbol: "PUNCH" };
    expect(tier(t, { name: "punch", symbol: "punch" })).toBe("T1");
    expect(tier(t, { name: "Remember Punch", symbol: "PUNCH" })).toBe("T2");
    expect(tier(t, { name: "Justice for punch", symbol: "JFP" })).toBe("T3");
    expect(tier({ name: "パンチ", symbol: "Punch" }, { name: "Justice for punch", symbol: "パンチ" })).toBe("T3");
    expect(tier(t, { name: "Doge", symbol: "DOGE" })).toBeNull();
    expect(tier({ name: "Alpha", symbol: "" }, { name: "Beta", symbol: "" })).toBeNull();
  });
  it("makes stable slugs, with a fallback for non-latin names", () => {
    expect(slugFor("MOONCAT", "MOONCAT")).toBe("mooncat");
    expect(slugFor("Heartbeat", "BEAT")).toBe("heartbeat-beat");
    expect(slugFor("猫", "猫")).toMatch(/^n-[a-z0-9]+$/);
    expect(slugFor("猫", "猫")).toBe(slugFor("猫", "猫"));
  });
});
