# Namesake

**Namesake counts every Solana token that shares a trending token's exact name.** It shows:
- how fast the same-name tokens launched;
- which one CoinGecko lists, if any;
- which one got the trading;
- which ones copied the contract address too.

Built for **Long Tail: a CoinGecko API Hackathon on Solana** (Analytics, data & media track). All work started on 12 Dec 2026.

> Status: the **engine** (data pipeline) is built and running. The site and UI are next. See [plan.md](plan.md).

## What it found on day one (12 Dec 2026)

- **470 tokens named MOONCAT** exist on Solana. 274 of them launched on 11 Dec, and 88 within a single hour.
- **The only MOONCAT listed on CoinGecko** is an unrelated token from June 2025.
- **The MOONCAT on the trending list launched 8th.** The one with 57% of reported volume launched 277th and has 24 holders.
- **Three MOONCATs share the look-alike address `4Hn2…xP7a`.**
- **Fresh trending names on the same day:** 148 "Heartbeat" tokens, all within 8 hours; 91 "ASTRA"; 25 "predict". CoinGecko lists none of them.

See [day0/RESULTS.md](day0/RESULTS.md).

**How Namesake differs from nearby projects:**
- doppelmint watches a fixed list of brands for impostors. Namesake takes a census of *every* trending name, including leaderless swarms where no original exists.
- Mobula's `isOGCoin` flag is prior art for "first token with this name".

## How it works

```
hourly   sweep    every new Solana pool (megafilter, newest first) → rolling 7-day name index
6-hourly census   trending names → page search to exhaustion → merge with the sweep → waves → metrics
daily    daily    day's index point → SHA-256 of the day's files → Solana memo (devnet for now)
```

For each trending name, the census reports the following.

| Metric | Meaning |
|---|---|
| Same-name tokens (≥N) | Exact name **and** ticker, after Unicode normalization. "≥" means the count is a floor. |
| Waves | Launches split wherever they pause for more than 7 days, so earlier swarms of the same name show up |
| Peak hour | The most launches inside any 60-minute window |
| Trending launch rank | Where the trending token sits in launch order |
| Volume leader | The token with the most reported 24h volume, its launch rank and holder count |
| Listing state | `listed-in-wave`, `listed-older-active`, `listed-older-inactive` or `no-listed-mint`. The address must match CoinGecko's Solana platform entry. |
| Look-alike addresses | Tokens in the wave sharing their first/last 4 characters. Launchpad vanity suffixes (`…pump`) are excluded. Compared with a control sample of unrelated tokens. |
| Exit pattern | Share of tokens older than 24h with < $100 of 24h volume |
| Enumeration | Search pages read, why the search stopped, and agreement with the hourly sweep |

**Language policy:** Namesake describes; it never accuses.
- It never uses "real", "fake", "clone", "scam" or "rug". A test fails the build if generated text does.
- It never names deployer wallets.
- Volume is always "reported volume".

## Setup

```bash
git clone https://github.com/Pavilion-devs/namesake && cd namesake
cp .env.example .env            # add COINGECKO_API_KEY (Analyst plan for deep search and megafilter)
npm install
npm test                        # unit tests, no key needed
npm run census -- --fixtures    # keyless end-to-end replay on MOONCAT fixture (add --rpc for live Solana forensics)
npm run sweep                   # one sweep of new Solana pools (first run: up to 400 calls)
npm run census                  # one census of the trending list (~1–2.5k calls); add --only=mooncat or --limit=5
npm run daily -- 2026-12-12     # daily aggregate + devnet memo anchor + daily thread draft
```

Outputs go to `data/`:

| Path | Contents |
|---|---|
| `latest.json` | The latest census |
| `census/<date>/<HHmm>.json` | Every census run |
| `rising.json` | Same-name swarms forming now |
| `daily/`, `index.json` | Daily points and the index |
| `anchors/` | Solana memo records |
| `index/` | Rolling sweep shards |

GitHub Actions runs the sweep hourly, the census every 6 hours and the daily job at 00:40 UTC. Each one commits `data/`.

## How the CoinGecko API is used

| Endpoint | Use |
|---|---|
| `/onchain/networks/solana/trending_pools` | Trigger list (pages 1–3) |
| `/onchain/search/pools` | Every pool for a name or ticker, paged until two pages in a row add no new same-name token. Analyst access removes the 10-page cap; MOONCAT needed 34 pages. |
| `/onchain/pools/megafilter` (`sort=pool_created_at_desc`) | Hourly sweep of every new Solana pool, including pump.fun bonding curves (~1,500 new tokens an hour) |
| `/onchain/networks/solana/tokens/{mint}/info` | Holders, `gt_verified` and launchpad status for the trending token, volume leader and listed token |
| `/onchain/networks/solana/pools/multi/{pools}` | Current data for tokens only the sweep found |
| `/coins/list?include_platform=true` | Confirms a CoinGecko listing really points at this Solana address |
| `coingecko_coin_id` (in search `include`) | Which same-name token, if any, is listed on CoinGecko |

The budget is ~5.5k credits a day: an hourly sweep plus 4 censuses. Every call is logged locally, without headers, under `logs/`.

## How Solana is used

- **Mint-address analysis:** look-alike contract addresses within a same-name wave, measured against a control sample.
- **Daily memo anchor:**
  1. Each daily file and census snapshot is hashed with SHA-256.
  2. The bundle's root hash is written through the SPL Memo program as `namesake:v1:<date>:sha256:<root>`.
  3. Anyone can re-hash the published files and compare them with the memo.

  This runs on devnet during the build; mainnet comes later.
- All data is Solana onchain data, via CoinGecko/GeckoTerminal.

## Attribution

Data by CoinGecko API · On-chain data provided by GeckoTerminal. Namesake publishes derived metrics, never raw API responses.
