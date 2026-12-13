import { CoinGecko } from "./client.js";
import { CoinsList, flattenPools, PoolRow, TokenInfo } from "./schemas.js";

export interface TokenFacts {
  mint: string;
  cgId: string | null;
  gtVerified: boolean | null;
  gtScore: number | null;
  holders: number | null;
  graduated: boolean | null;
}

const cache = new Map<string, TokenFacts | null>();

/** Token info for one mint (holders, gt_verified, launchpad). Cached per run. */
export async function tokenFacts(cg: CoinGecko, mint: string): Promise<TokenFacts | null> {
  if (cache.has(mint)) return cache.get(mint)!;
  let out: TokenFacts | null = null;
  try {
    const a = TokenInfo.parse(await cg.get(`/onchain/networks/solana/tokens/${mint}/info`)).data.attributes;
    out = {
      mint,
      cgId: a.coingecko_coin_id ?? null,
      gtVerified: a.gt_verified ?? null,
      gtScore: a.gt_score ?? null,
      holders: a.holders?.count ?? null,
      graduated: a.launchpad_details?.completed ?? null,
    };
  } catch (e) {
    console.warn(`token info ${mint.slice(0, 6)}…: ${(e as Error).message.slice(0, 120)}`);
  }
  cache.set(mint, out);
  return out;
}

/** Current pool data for pools we only know from the sweep (30 per call). */
export async function poolsMulti(cg: CoinGecko, pools: string[]): Promise<PoolRow[]> {
  const out: PoolRow[] = [];
  for (let i = 0; i < pools.length; i += 30) {
    const chunk = pools.slice(i, i + 30);
    try {
      out.push(...flattenPools(await cg.get(`/onchain/networks/solana/pools/multi/${chunk.join(",")}`, { include: "base_token" })));
    } catch (e) {
      console.warn(`pools/multi: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  return out;
}

/** CoinGecko coin id → Solana mint, for the platform-address check. One call per run. */
export async function solanaPlatformMap(cg: CoinGecko): Promise<Map<string, string>> {
  const list = CoinsList.parse(await cg.get("/coins/list", { include_platform: true }));
  const m = new Map<string, string>();
  for (const c of list) {
    const addr = c.platforms?.solana;
    if (addr) m.set(c.id, addr);
  }
  return m;
}
