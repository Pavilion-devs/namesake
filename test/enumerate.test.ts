import { describe, expect, it } from "vitest";
import { enumerate } from "../engine/enumerate.js";

function page(mints: string[], name = "Cat", symbol = "CAT") {
  return {
    data: mints.map((m) => ({ id: `solana_P${m}`, type: "pool", attributes: { address: `P${m}`, pool_created_at: "2026-12-11T00:00:00Z", reserve_in_usd: "1", volume_usd: { h24: "10" } }, relationships: { base_token: { data: { id: `solana_${m}` } }, dex: { data: { id: "pumpswap" } } } })),
    included: mints.map((m) => ({ id: `solana_${m}`, type: "token", attributes: { address: m, name: m.startsWith("o") ? "Other" : name, symbol, coingecko_coin_id: null } })),
  };
}

describe("enumerate stop rule", () => {
  it("stops after two pages in a row with no new same-name token", async () => {
    const pages: Record<number, any> = { 1: page(["a", "b"]), 2: page(["c"]), 3: page(["o1"]), 4: page(["a", "o2"]), 5: page(["z"]) };
    let calls = 0;
    const cg = { get: async (_p: string, q: any) => { calls++; return pages[q.page] ?? { data: [] }; } } as any;
    const en = await enumerate(cg, { name: "Cat", symbol: "CAT" }, [], [], { pageCap: 40 });
    expect([...en.mints.keys()].sort()).toEqual(["a", "b", "c"]);
    expect(en.queries[0]).toMatchObject({ pages: 4, stop: "no_new_same_name" });
    expect(en.sameTicker).toBe(2); // o1, o2 share the ticker
    expect(calls).toBe(4);
  });
  it("adds sweep-only mints and measures overlap inside covered windows", async () => {
    const cg = { get: async (_p: string, q: any) => (q.page === 1 ? page(["a", "b"]) : { data: [] }) } as any;
    const sweep = [{ m: "a", n: "Cat", s: "CAT", t: "2026-12-11T00:00:00Z", d: "pump-fun", p: "Pa" }, { m: "s", n: "Cat", s: "CAT", t: "2026-12-11T00:05:00Z", d: "pump-fun", p: "Ps" }];
    const en = await enumerate(cg, { name: "Cat", symbol: "CAT" }, sweep, [{ from: "2026-12-10T00:00:00Z", to: "2026-12-12T00:00:00Z" }], { pageCap: 40 });
    expect(en.mints.get("s")!.source).toBe("sweep");
    expect(en.mints.get("a")!.source).toBe("both");
    expect(en.overlap).toMatchObject({ search: 2, sweep: 2, both: 1 });
    expect(en.overlap.ratio).toBeCloseTo(1 / 3);
  });
});
