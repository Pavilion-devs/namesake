# Namesake

**Live site:** **https://namesake-sol.vercel.app**  
**Demo video (1:47):** **https://x.com/usetoluva/status/2132965392717107480**  
**Track:** Analytics, Data & Media — *Long Tail: a CoinGecko API Hackathon on Solana* (all work started 12 Dec 2026)

**Namesake counts every Solana token that shares a trending token's exact name.** Every 6 hours it takes a census across trending Solana tokens, cross-checks against an hourly sweep of every new Solana pool, reads Token-2022/Metaplex metadata from Solana mainnet, and anchors each day's archive SHA-256 hash on Solana mainnet-beta via SPL Memo.

No wallet connection or login is required to use the analytics or verify snapshots.

---

## Judges: 3-minute tour

1. **Today's census** — [namesake-sol.vercel.app](https://namesake-sol.vercel.app): lead wave headline, busiest hour, trending rank, volume leader, interactive launch timeline, and top-10 waves table.
2. **Paste any name or Solana mint** — press `/` anywhere in the header (try `MOONCAT`, `TwoStrangers`, or paste `4Hn2FsdkAMwek1uBzYFm4iS3pNAgCL6ftwh8rMP5xP7a`) for an instant one-sentence answer on launch rank and CoinGecko listing status.
3. **Full wave forensics** — [namesake-sol.vercel.app/n/mooncat](https://namesake-sol.vercel.app/n/mooncat): 296-token launch timeline, the four tokens that matter (first, trending, CoinGecko-listed, volume leader), volume breakdown, look-alike Solana contract addresses (`4Hn2…xP7a`), downloadable Satori PNG share card, and embed snippet.
4. **Multi-day trend & X thread** — [namesake-sol.vercel.app/weekly](https://namesake-sol.vercel.app/weekly): day-by-day metrics across closed censuses plus one-click copy/post for the template-written daily X thread.
5. **Cryptographic verification on Solana mainnet** — [namesake-sol.vercel.app/verify](https://namesake-sol.vercel.app/verify): click **Verify in browser** on `2026-12-14` to hash the published JSON files with Web Crypto SHA-256 and confirm them live against the SPL Memo transaction at mainnet slot `481,689,908`.

---

## Live screenshots

![Namesake Today — live census and burst timeline](docs/screenshots/today.png)

![Namesake wave card — MOONCAT launch timeline and callouts](docs/screenshots/mooncat.png)

![Namesake Verify — live Solana mainnet SPL Memo verification](docs/screenshots/verify.png)

---

## What Namesake found (12–15 Dec 2026)

- **Across 3 closed days (12–14 Dec, 87 fresh trending names):**
  - **87%** had ≥5 same-name tokens (**median wave: 51.5 tokens**).
  - **48%** of trending tokens were **not** the first token to launch with that name.
  - **85%** of non-flagged volume leaders launched after the first token.
  - **44%** of waves had a ≤50-holder token leading reported 24h volume.
  - **99.1%** of reported wave volume sat outside CoinGecko-listed tokens; **79%** of fresh waves had no CoinGecko listing at all.
- **Multi-day growth — TwoStrangers (`$TWO`):** climbed from **≥365** tokens (12 Dec) → **459** (13 Dec) → **506** (14 Dec) → **≥616** (15 Dec, 10:11 UTC). CoinGecko lists the 11th launch; on 15 Dec the **544th** launch led reported 24h volume (**76% of $42.0M**) with **30 holders**.
- **Look-alike Solana addresses — MOONCAT:** **296** tokens launched since 6 Dec (**88 in a single hour**). CoinGecko lists only an older token from June 2025. **13** wave mints share look-alike contract addresses (`4Hn2…xP7a`, vs `0` expected in random control). Live Solana mainnet RPC inspection confirms the look-alike mints are Token-2022 and share metadata host `j7m.io`.

See [day0/RESULTS.md](day0/RESULTS.md) for the day-one baseline audit.

---

## Verified Solana mainnet-beta anchors

Every day's published archive (`data/daily/<date>.json` + `data/census/<date>/*.json`) is hashed byte-for-byte into a canonical SHA-256 root and written to Solana mainnet-beta via the SPL Memo program (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) as `namesake:v1:<date>:sha256:<root>`.

Publisher signer: [`Fs439HvqH9t5K8P6wPxb5T5VWbW4ApcqugTy1q1o5Ge`](https://solscan.io/account/Fs439HvqH9t5K8P6wPxb5T5VWbW4ApcqugTy1q1o5Ge)

| Date | Cluster | Mainnet Slot | Transaction |
|---|---|---|---|
| `2026-12-14` | `mainnet-beta` | `481,689,908` | [`5kFjHeFK…C2g8oan`](https://solscan.io/tx/5kFjHeFKw5XzcMPttL2SaWnVHf7Qm22ZzmDG8KQA7Xk7RCdiLkYay3T2xruwhq1DSModY8G8cKRNMWiTuC2g8oan) |
| `2026-12-13` | `mainnet-beta` | `481,689,919` | [`2s7ntyjB…eb9jaFg`](https://solscan.io/tx/2s7ntyjBRYDm2bGhZdZ7yMhuiYbHBZBwDQKqf7UTJavS5pteNxYtKjugM6UtW5naSm4cDHVAd1Ukr4tTaeb9jaFg) |
| `2026-12-12` | `mainnet-beta` | `481,689,930` | [`5wuzhH4b…n7C9vYT`](https://solscan.io/tx/5wuzhH4b3iurRh9qnWMPQph82ZiSb45g7CwW52HyQcUWhgBFi2pGsyx56tGCEvjGrwTbSYcKde2H2So7nn7C9vYT) |

---

## How it works

```text
hourly    sweep    every new Solana pool (megafilter, newest first) → rolling 7-day name index + rising.json
6-hourly  census   trending names → deep Analyst search pagination → merge with sweep → waves, address control & Solana RPC forensics
daily     daily    daily aggregate → Solana mainnet SPL Memo anchor → template-written 5-post X thread
on push   site     Astro 5 static build (200+ pages, Satori OG PNGs, embeds, /verify) → auto-deployed on Vercel
```

| Metric | Meaning |
|---|---|
| Same-name tokens (`≥N`) | Exact normalized name **and** ticker (Unicode NFKC + invisible-character stripping). `≥` marks a floor when search capped out or sweep found extras. |
| Waves | Launches split wherever activity pauses for >7 days, separating earlier waves from current bursts. |
| Peak hour | Maximum launches inside any 60-minute sliding window. |
| Trending launch rank | Position of the trending mint in launch order inside the wave. |
| Volume leader | Mint with highest reported 24h volume, its launch rank, and holder count (low-holder flag when ≥$1M vol with ≤50 holders). |
| Listing state | `listed-in-wave`, `listed-older-active`, `listed-older-inactive`, or `no-listed-mint`, verified against CoinGecko's Solana platform address. |
| Look-alike addresses | Prefix/suffix 4-char base58 matches (excluding learned launchpad vanity suffixes like `…pump`) tested against a 50-draw bootstrap control (`p ≤ 0.05`). |
| Enumeration audit | Search pages read, stop reason, and agreement percentage with the independent hourly new-pool sweep. |

---

## Setup & keyless verification

You can run the full test suite, replay the census engine without any API key, and build the site locally:

```bash
git clone https://github.com/Pavilion-devs/namesake && cd namesake
npm install
npm --prefix site ci

# 1. Typecheck + 32 unit & policy tests (no API key needed)
npm run typecheck && npm test

# 2. Keyless end-to-end census replay on the MOONCAT fixture
npm run census -- --fixtures
# Optional: include live Solana mainnet Token-2022 / Metaplex RPC inspection
npm run census -- --fixtures --rpc

# 3. Build & preview the static site locally
npm run build && npm run preview
```

To run live data collection with your own CoinGecko Analyst API key:

```bash
cp .env.example .env            # set COINGECKO_API_KEY
npm run sweep                   # hourly new-pool sweep
npm run census -- --limit=5     # live census (or --only=mooncat)
npm run daily -- 2026-12-14     # aggregate + Solana memo anchor + daily X thread
```

---

## How the CoinGecko API is used

| Endpoint | Role in Namesake |
|---|---|
| `/onchain/networks/solana/trending_pools` | Trigger list of trending Solana pools (pages 1–3) |
| `/onchain/search/pools` | Deep Analyst search pagination per trending name until 2 consecutive pages add no new same-name token (e.g., MOONCAT required 34 pages; TwoStrangers required 42) |
| `/onchain/pools/megafilter` (`sort=pool_created_at_desc`) | Hourly sweep of every new Solana pool (~1,500 launches/hr) to cross-check search completeness and detect waves forming before they trend |
| `/onchain/networks/solana/tokens/{mint}/info` | Holder count, `gt_verified`, and launchpad status for the trending, volume-leading, and listed mints |
| `/onchain/networks/solana/pools/multi/{pools}` | Current pool stats for mints discovered only in the hourly sweep |
| `/coins/list?include_platform=true` | Verifies that a CoinGecko coin listing actually maps to the Solana mint address |
| `coingecko_coin_id` (via search `include`) | Identifies which same-name token, if any, carries a CoinGecko listing |

Budget: ~5.5k credits/day across 24 hourly sweeps and 4 daily censuses. API keys are never logged, committed, or shipped to the browser; all published JSON contains derived metrics only.

---

## How Solana is used

1. **Mainnet SPL Memo anchoring & browser verification:** Daily census bundles are SHA-256 hashed and anchored on **Solana mainnet-beta** via SPL Memo (`Fs439HvqH9t5K8P6wPxb5T5VWbW4ApcqugTy1q1o5Ge`). [namesake-sol.vercel.app/verify](https://namesake-sol.vercel.app/verify) re-hashes the published archive files client-side with Web Crypto and verifies the memo live against Solana JSON-RPC.
2. **Live mainnet Token-2022 & Metaplex RPC forensics (`engine/solana-forensics.ts`):** Batches `getMultipleAccountsInfo` calls against Solana mainnet to decode SPL mint/freeze authority flags, embedded Token-2022 TLV `TokenMetadata` extensions (type 19), and legacy Metaplex `MetadataV1` PDAs, surfacing shared metadata hosting across look-alike mints.
3. **Solana base58 address clustering (`engine/address.ts`):** Compares leading/trailing 4-character matches inside each wave against a 50-draw random control sampled from unrelated Solana launches, excluding launchpad vanity suffixes (`…pump`, `…bonk`).

---

## Language policy & attribution

- **Neutral language:** Namesake describes counts, timing, holders, and addresses — it never accuses. Banned words (`real`, `fake`, `clone`, `scam`, `impostor`, `rug`, `legit`, `fraud`, `copycat`) and accusing token labels fail CI tests ([engine/policy.ts](engine/policy.ts), [test/policy.test.ts](test/policy.test.ts)). Deployer wallets are never named.
- **Display safety:** Display-layer filtering hides slurs/hate speech in token names from public leaderboards, headlines, and threads while keeping counts honest ([engine/redact.ts](engine/redact.ts)).
- **Attribution:** Data by CoinGecko API · On-chain data provided by GeckoTerminal. Namesake publishes derived metrics, never raw API responses.
