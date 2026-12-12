import { readFileSync } from "node:fs";
import type { MintRecord } from "../engine/enumerate.js";
import type { PoolRow } from "../engine/schemas.js";

export function pool(mint: string, over: Partial<PoolRow> = {}): PoolRow {
  return { pool: `P${mint}`, dex: "pumpswap", createdAt: null, reserveUsd: 1000, volume24hUsd: 0, tx24: 0, traders24: 0, tx1: 0, traders1: 0, mint, name: "X", symbol: "X", cgId: null, ...over };
}

export function rec(mint: string, launchedAt: string, vol = 0, cgId: string | null = null, over: Partial<PoolRow> = {}): MintRecord {
  return { mint, name: "X", symbol: "X", launchedAt, cgId, source: "search", pools: [pool(mint, { createdAt: launchedAt, volume24hUsd: vol, cgId, ...over })] };
}

export function mooncat() {
  const f = JSON.parse(readFileSync(new URL("./fixtures/mooncat.json", import.meta.url), "utf8"));
  const mints: MintRecord[] = f.mints.map((m: any) => rec(m.mint, m.launchedAt, m.vol, m.cgId, { dex: m.dex }));
  return { ...f, records: mints, platform: new Map(Object.entries(f.listed)) as Map<string, string> };
}
