import { z } from "zod";
import { num } from "./util.js";

/** Only the fields the engine relies on are validated; everything else passes through. */

const N = z.number().nullable().optional();
const TxWindow = z.object({ buys: N, sells: N, unique_traders: N }).passthrough();

export const PoolAttrs = z
  .object({
    address: z.string(),
    name: z.string().nullable().optional(),
    pool_created_at: z.string().nullable(),
    reserve_in_usd: z.union([z.string(), z.number()]).nullable().optional(),
    volume_usd: z.object({ h24: z.union([z.string(), z.number()]).nullable().optional() }).passthrough().optional(),
    transactions: z.object({ h1: TxWindow.nullable().optional(), h24: TxWindow.nullable().optional() }).passthrough().nullable().optional(),
  })
  .passthrough();

const Rel = z.object({ data: z.object({ id: z.string(), type: z.string().optional() }).nullable() }).optional();

export const Pool = z.object({
  id: z.string(),
  type: z.string(),
  attributes: PoolAttrs,
  relationships: z.object({ base_token: Rel, quote_token: Rel, dex: Rel }).passthrough(),
});

export const TokenAttrs = z
  .object({
    address: z.string(),
    name: z.string().nullable(),
    symbol: z.string().nullable(),
    coingecko_coin_id: z.string().nullable().optional(),
  })
  .passthrough();

export const Included = z.object({ id: z.string(), type: z.string(), attributes: z.any() });

export const PoolList = z.object({
  data: z.array(z.unknown()).nullable().default([]),
  included: z.array(Included).optional().default([]),
});

export const TokenInfo = z.object({
  data: z.object({
    attributes: z
      .object({
        address: z.string(),
        name: z.string().nullable().optional(),
        symbol: z.string().nullable().optional(),
        coingecko_coin_id: z.string().nullable().optional(),
        gt_verified: z.boolean().nullable().optional(),
        gt_score: z.number().nullable().optional(),
        holders: z.object({ count: z.number().nullable().optional() }).passthrough().nullable().optional(),
        launchpad_details: z
          .object({ graduation_percentage: z.number().nullable().optional(), completed: z.boolean().nullable().optional() })
          .passthrough()
          .nullable()
          .optional(),
      })
      .passthrough(),
  }),
});

export const CoinsList = z.array(
  z.object({ id: z.string(), symbol: z.string(), name: z.string(), platforms: z.record(z.string(), z.string().nullable()).optional() }).passthrough(),
);

/** A pool flattened with its base token, as the engine uses it. */
export interface PoolRow {
  pool: string;
  dex: string | null;
  createdAt: string | null;
  reserveUsd: number;
  volume24hUsd: number;
  tx24: number;
  traders24: number;
  tx1: number;
  traders1: number;
  mint: string;
  name: string;
  symbol: string;
  cgId: string | null;
}

/** Pools that failed validation (counted, never silently dropped from the run summary). */
export let skippedPools = 0;

const addrFromId = (id?: string | null) => (id ? id.slice(id.indexOf("_") + 1) : "");

export function flattenPools(raw: unknown): PoolRow[] {
  const parsed = PoolList.parse(raw);
  const tokens = new Map<string, z.infer<typeof TokenAttrs>>();
  for (const inc of parsed.included) {
    if (inc.type !== "token") continue;
    const t = TokenAttrs.safeParse(inc.attributes);
    if (t.success) tokens.set(inc.id, t.data);
  }
  const rows: PoolRow[] = [];
  for (const item of parsed.data ?? []) {
    const ok = Pool.safeParse(item);
    if (!ok.success) {
      skippedPools++;
      continue;
    }
    const p = ok.data;
    const baseId = p.relationships.base_token?.data?.id ?? null;
    const t = baseId ? tokens.get(baseId) : undefined;
    const a = p.attributes;
    const tx = (w?: z.infer<typeof TxWindow> | null) => num(w?.buys) + num(w?.sells);
    rows.push({
      pool: a.address,
      dex: p.relationships.dex?.data?.id ?? null,
      createdAt: a.pool_created_at ?? null,
      reserveUsd: num(a.reserve_in_usd),
      volume24hUsd: num(a.volume_usd?.h24),
      tx24: tx(a.transactions?.h24),
      traders24: num(a.transactions?.h24?.unique_traders),
      tx1: tx(a.transactions?.h1),
      traders1: num(a.transactions?.h1?.unique_traders),
      mint: t?.address ?? addrFromId(baseId),
      name: t?.name ?? "",
      symbol: t?.symbol ?? "",
      cgId: t?.coingecko_coin_id ?? null,
    });
  }
  return rows;
}
