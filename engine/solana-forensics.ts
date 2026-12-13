import { Connection, PublicKey } from "@solana/web3.js";

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const METAPLEX_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

export interface MintOnChainInfo {
  mint: string;
  program: "spl-token" | "token-2022" | "other";
  mint_authority_revoked: boolean | null;
  freeze_authority_revoked: boolean | null;
  metadata_source: "token-2022" | "metaplex" | null;
  metadata_uri: string | null;
  metadata_host: string | null;
}

export interface HostCluster {
  host: string;
  count: number;
  mints: string[];
}

export interface UriCluster {
  uri: string;
  count: number;
  mints: string[];
}

export interface WaveSolanaForensics {
  rpc_cluster: "mainnet-beta";
  mints_checked: number;
  token_2022_count: number;
  spl_token_count: number;
  mint_authority_revoked_count: number;
  freeze_authority_revoked_count: number;
  shared_metadata_uris: UriCluster[];
  shared_metadata_hosts: HostCluster[];
  mints: MintOnChainInfo[];
}

/** Parse base 82-byte SPL Token / Token-2022 mint layout for authority flags. */
export function parseMintAuthorities(raw: Uint8Array | Buffer | null | undefined): {
  mint_authority_revoked: boolean | null;
  freeze_authority_revoked: boolean | null;
} {
  if (!raw || raw.length < 82) return { mint_authority_revoked: null, freeze_authority_revoked: null };
  const buf = Buffer.from(raw);
  return {
    mint_authority_revoked: buf.readUInt32LE(0) === 0,
    freeze_authority_revoked: buf.readUInt32LE(46) === 0,
  };
}

/** Parse Token-2022 TLV TokenMetadata extension (type 19) embedded after byte 166. */
export function parseToken2022Metadata(raw: Uint8Array | Buffer | null | undefined): { name: string; symbol: string; uri: string } | null {
  if (!raw || raw.length < 170) return null;
  const buf = Buffer.from(raw);
  if (buf[165] !== 1) return null; // AccountType::Mint
  let off = 166;
  while (off + 4 <= buf.length) {
    const type = buf.readUInt16LE(off);
    const len = buf.readUInt16LE(off + 2);
    off += 4;
    if (off + len > buf.length) break;
    if (type === 19) {
      let p = off + 64; // skip updateAuthority (32) + mint (32); never expose wallets
      const readStr = () => {
        if (p + 4 > off + len) return "";
        const l = buf.readUInt32LE(p);
        p += 4;
        if (l > 512 || p + l > off + len) return "";
        const s = buf.subarray(p, p + l).toString("utf8").replace(/\0+$/g, "").trim();
        p += l;
        return s;
      };
      return { name: readStr(), symbol: readStr(), uri: readStr() };
    }
    off += len;
  }
  return null;
}

/** Parse legacy Metaplex Token Metadata account (MetadataV1, key === 4). */
export function parseMetaplexMetadata(raw: Uint8Array | Buffer | null | undefined): { name: string; symbol: string; uri: string } | null {
  if (!raw || raw.length < 77) return null;
  const buf = Buffer.from(raw);
  if (buf[0] !== 4) return null;
  let off = 65; // skip key (1) + updateAuthority (32) + mint (32)
  const readStr = () => {
    if (off + 4 > buf.length) return "";
    const len = buf.readUInt32LE(off);
    off += 4;
    if (len > 512 || off + len > buf.length) return "";
    const s = buf.subarray(off, off + len).toString("utf8").replace(/\0+$/g, "").trim();
    off += len;
    return s;
  };
  return { name: readStr(), symbol: readStr(), uri: readStr() };
}

export function extractHost(uri: string | null | undefined): string | null {
  if (!uri) return null;
  try {
    const u = new URL(uri);
    return u.hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

/** Aggregate neutral on-chain metadata & authority facts across inspected mints (never names wallets). */
export function summarizeForensics(infos: MintOnChainInfo[]): WaveSolanaForensics {
  const byUri = new Map<string, string[]>();
  const byHost = new Map<string, string[]>();
  for (const m of infos) {
    if (m.metadata_uri) (byUri.get(m.metadata_uri) ?? byUri.set(m.metadata_uri, []).get(m.metadata_uri)!).push(m.mint);
    if (m.metadata_host) (byHost.get(m.metadata_host) ?? byHost.set(m.metadata_host, []).get(m.metadata_host)!).push(m.mint);
  }
  const sharedUris: UriCluster[] = [...byUri.entries()]
    .filter(([, ms]) => ms.length > 1)
    .map(([uri, mints]) => ({ uri, count: mints.length, mints }))
    .sort((a, b) => b.count - a.count);
  const sharedHosts: HostCluster[] = [...byHost.entries()]
    .filter(([, ms]) => ms.length > 1)
    .map(([host, mints]) => ({ host, count: mints.length, mints }))
    .sort((a, b) => b.count - a.count);

  return {
    rpc_cluster: "mainnet-beta",
    mints_checked: infos.length,
    token_2022_count: infos.filter((m) => m.program === "token-2022").length,
    spl_token_count: infos.filter((m) => m.program === "spl-token").length,
    mint_authority_revoked_count: infos.filter((m) => m.mint_authority_revoked === true).length,
    freeze_authority_revoked_count: infos.filter((m) => m.freeze_authority_revoked === true).length,
    shared_metadata_uris: sharedUris,
    shared_metadata_hosts: sharedHosts,
    mints: infos,
  };
}

/**
 * Batch-inspect up to 30 Solana mints directly via mainnet RPC (`getMultipleAccountsInfo`).
 * Extracts SPL/Token-2022 authority flags + Token-2022 TLV or Metaplex Metadata URIs.
 * Returns null gracefully if the RPC endpoint times out or rate-limits.
 */
export async function inspectMintsOnChain(
  mints: string[],
  rpcUrl = process.env.SOLANA_MAINNET_RPC_URL ?? "https://api.mainnet-beta.solana.com",
): Promise<WaveSolanaForensics | null> {
  const unique = [...new Set(mints.filter(Boolean))].slice(0, 30);
  if (!unique.length) return null;
  try {
    const conn = new Connection(rpcUrl, "confirmed");
    const pks = unique.map((m) => new PublicKey(m));
    const pdas = await Promise.all(
      pks.map(async (pk) => (await PublicKey.findProgramAddress([Buffer.from("metadata"), METAPLEX_PROGRAM_ID.toBytes(), pk.toBytes()], METAPLEX_PROGRAM_ID))[0]),
    );
    const [mintAccs, metaAccs] = await Promise.all([conn.getMultipleAccountsInfo(pks), conn.getMultipleAccountsInfo(pdas)]);
    const infos: MintOnChainInfo[] = unique.map((mint, i) => {
      const acc = mintAccs[i];
      const owner = acc?.owner.toBase58() ?? "";
      const program = owner === TOKEN_2022_PROGRAM_ID ? "token-2022" : owner === TOKEN_PROGRAM_ID ? "spl-token" : "other";
      const auth = parseMintAuthorities(acc?.data);
      const t22 = program === "token-2022" ? parseToken2022Metadata(acc?.data) : null;
      const mp = !t22 ? parseMetaplexMetadata(metaAccs[i]?.data) : null;
      const meta = t22 ?? mp;
      const uri = meta?.uri || null;
      return {
        mint,
        program,
        ...auth,
        metadata_source: t22 ? "token-2022" : mp ? "metaplex" : null,
        metadata_uri: uri,
        metadata_host: extractHost(uri),
      };
    });
    return summarizeForensics(infos);
  } catch (e) {
    console.warn(`solana-forensics skipped: ${(e as Error).message.slice(0, 120)}`);
    return null;
  }
}
