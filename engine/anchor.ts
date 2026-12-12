import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, relative } from "node:path";
import bs58 from "bs58";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, sendAndConfirmTransaction, Transaction, TransactionInstruction } from "@solana/web3.js";
import { DATA, ROOT } from "./config.js";
import { snapshotsForDay } from "./snapshot.js";
import { canonicalJson, isoNow, log, sha256, writeJson } from "./util.js";

export const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export interface AnchorBundle {
  v: 1;
  date: string;
  files: Record<string, string>; // repo-relative path → sha256 of file bytes
}

/** The day's files (daily aggregate + every census snapshot), hashed byte for byte. */
export function bundleFor(day: string): AnchorBundle {
  const files: Record<string, string> = {};
  const add = (abs: string) => {
    if (existsSync(abs)) files[relative(ROOT, abs)] = sha256(readFileSync(abs));
  };
  add(join(DATA, "daily", `${day}.json`));
  for (const { file } of snapshotsForDay(day)) add(file);
  return { v: 1, date: day, files };
}

export const bundleRoot = (b: AnchorBundle) => sha256(canonicalJson(b));
export const memoText = (b: AnchorBundle) => `namesake:v1:${b.date}:sha256:${bundleRoot(b)}`;

async function loadKeypair(cluster: string): Promise<Keypair> {
  const b58 = process.env.ANCHOR_KEYPAIR_B58;
  if (b58) return await Keypair.fromSecretKey(bs58.decode(b58));
  if (cluster !== "devnet") throw new Error("ANCHOR_KEYPAIR_B58 is required outside devnet");
  const file = join(ROOT, "keys", "anchor-devnet.json"); // gitignored
  if (existsSync(file)) return await Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(file, "utf8"))));
  const kp = await Keypair.generate();
  mkdirSync(join(ROOT, "keys"), { recursive: true });
  writeFileSync(file, JSON.stringify([...kp.secretKey]), { mode: 0o600 });
  log(`created devnet anchor keypair ${kp.publicKey.toBase58()} (keys/anchor-devnet.json, gitignored)`);
  return kp;
}

/** Write the day's root hash to Solana through the SPL Memo program. Devnet funds itself by airdrop. */
export async function anchorDay(day: string) {
  const cluster = process.env.SOLANA_CLUSTER ?? "devnet";
  const rpc = process.env.SOLANA_RPC_URL ?? (cluster === "devnet" ? "https://api.devnet.solana.com" : "https://api.mainnet-beta.solana.com");
  const bundle = bundleFor(day);
  if (!Object.keys(bundle.files).length) throw new Error(`nothing to anchor for ${day}`);
  const memo = memoText(bundle);
  const conn = new Connection(rpc, "confirmed");
  const kp = await loadKeypair(cluster);

  if (cluster === "devnet") {
    const bal = Number(await conn.getBalance(kp.publicKey));
    if (bal < 0.01 * LAMPORTS_PER_SOL) {
      log(`devnet balance ${bal / LAMPORTS_PER_SOL} SOL, requesting airdrop`);
      try {
        const sig = await conn.requestAirdrop(kp.publicKey, LAMPORTS_PER_SOL);
        const bh = await conn.getLatestBlockhash();
        await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
      } catch {
        throw new Error(`anchor wallet ${kp.publicKey.toBase58()} has no devnet SOL and the airdrop was refused; fund it at https://faucet.solana.com (devnet)`);
      }
    }
  }

  const ix = new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo, "utf8") });
  const signature = await sendAndConfirmTransaction(conn, new Transaction().add(ix), [kp], { commitment: "confirmed" });
  const record = {
    date: day,
    cluster,
    signer: kp.publicKey.toBase58(),
    signature,
    memo,
    root: bundleRoot(bundle),
    bundle,
    explorer: `https://solscan.io/tx/${signature}${cluster === "devnet" ? "?cluster=devnet" : ""}`,
    anchored_at: isoNow(),
  };
  writeJson(join(DATA, "anchors", `${day}.json`), record);
  log(`anchored ${day} on ${cluster}: ${signature}`);
  return record;
}
