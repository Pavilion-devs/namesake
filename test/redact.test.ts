import { describe, expect, it } from "vitest";
import { displaySafety, isDisplaySafe, maskUnsafeText } from "../engine/redact.js";

describe("display moderation", () => {
  it("flags slurs observed in live pump.fun sweeps and masks them", () => {
    expect(isDisplaySafe("Nigga Its Over", "NIO")).toBe(false);
    expect(isDisplaySafe("Jewish Neggy", "JewNeegy")).toBe(false);
    const s = displaySafety("Nigga Its Over", "NIO", "Nigga Its Over ($NIO)");
    expect(s.display_safe).toBe(false);
    expect(s.display_label).toBe("N***a Its Over ($NIO)");
    expect(maskUnsafeText("Jewish Neggy")).toBe("Jewish N***y");
  });
  it("leaves normal memecoin names untouched", () => {
    for (const [name, sym] of [
      ["MOONCAT", "MOONCAT"],
      ["Fartcoin", "FARTCOIN"],
      ["Claudeligula", "CALYPSO"],
      ["Nigeria Coin", "NGN"],
      ["greater-fool asset", "FOOL"],
    ]) {
      expect(isDisplaySafe(name, sym)).toBe(true);
    }
  });
});
