# Namesake: build spec

**Track:** Long Tail, Analytics, data & media (CoinGecko × Superteam).
**Deadline:** 15 Dec 2026, 23:59:59 UTC.
**Spec date:** 12 Dec 2026.
**Status:** spec only. No code yet. Every number from the research phase must be re-derived with the Analyst key before it appears in the product or the video.

> **One line:** Namesake counts every Solana token that shares a trending token's exact name. It shows how fast the copies launched, which one CoinGecko lists (if any), which one got the trading, and which ones copied the contract address too. It publishes a card per name, a daily leaderboard, a weekly index, and a ready-to-post thread and clip.

The name was checked on 12 Dec: no field repo (1,334 scanned) and no GitHub repo created since 25 Nov uses "Namesake".

---

## 1. Who it's for and what they get

| Reader | Their problem today | What Namesake gives them |
|---|---|---|
| CT writers, newsletter editors, KOLs | They post a ticker and readers buy the wrong mint. GeckoTerminal search shows a raw list, page after page. | A card saying "≥N tokens named X launched in Yh. CoinGecko lists: [this mint] / none", plus a pasteable embed and a PNG. |
| Community mods | People ask "which one is real?" and mods have no source to cite. | A permalink with the listed mint (or "no listed mint"), with the evidence rule printed on it. |
| Researchers and analysts covering memecoin "metas" | Same-name swarms only show up in one-off investigations (Bitquery, DEXTools). | A recurring dataset: wave size, launch burst, "first ≠ winner", address mimicry, exit pattern, and a weekly index. |

**Why it's Analytics, not Consumer:** people mainly *read* what it produces. There is no wallet connect and no swap button.

---

## 2. Definitions (the method in plain terms)

These definitions are the product. Every card links to them.

- **Trigger token:** a base token on Solana's `trending_pools` (pages 1–3) at run time.
- **Normalized name/symbol:** NFKC, then casefold, strip zero-width characters (U+200B–U+200D, U+FEFF), collapse whitespace, trim.
- **Tiers:**
  - **T1, same name:** normalized name AND symbol both equal the trigger's. Only T1 drives headlines.
  - **T2, same ticker:** same symbol, different name. Counted on the detail page, never in the headline.
  - **T3, related name:** the name contains the root, or name and symbol are swapped (the "Justice for Punch" case, symbol パンチ). Shown as context. Never called a copy. This is a stretch goal.
- **Wave:** the T1 mints whose first pool was created between 72h before the trigger first trended and now. T1 mints older than that are **older namesakes**, listed separately. This is how a 2025 MOONCAT is kept apart from the 11 Dec wave.
- **Listing state** (exactly one per wave):
  - `listed-in-wave`: a wave mint has a `coingecko_coin_id`, AND that coin's Solana platform address in `/coins/list?include_platform=true` equals the mint.
  - `listed-namesake-inactive`: no wave mint is listed, but an older namesake is, and its 24h volume is under 1% of the wave's.
  - `no-listed-mint`: neither of the above.
- **Launch time:** the earliest `pool_created_at` seen for the mint, across search, sweep and pool data. Stretch goal: confirm it against the mint's first signature via Solana RPC.
- **Launch rank:** order by launch time within the wave, starting at 1.
- **Volume leader:** the wave mint with the highest summed 24h reported volume across its pools.
- **Counts are floors:** N is published as "≥N" unless both enumeration sources agree and search ran out naturally (see §4). Every card prints "pages read X · sweep overlap Y%".

**Language policy (hard rule, enforced in templates):**
- Allowed words: "same-name token", "listed / unlisted on CoinGecko", "address-similar", "launch rank".
- Never "real", "fake", "clone", "scam", "impostor" or "rug".
- Never name or link deployer wallets.
- Dollar figures are "reported volume" and always come second to counts and timing.

---

## 3. Metrics

Per wave (one census card):

| Metric | Definition | Why it matters |
|---|---|---|
| **Wave size N** | Distinct T1 mints in the wave, as ≥N | The headline |
| **Launch burst** | Wave mints launched within 60 min of the first | "31 in the first hour" |
| **Median launch gap** | Median seconds between consecutive launches | Measures speed |
| **Trending launch rank** | Launch rank of the mint on the trending list | "The trending one was #5" |
| **Leader launch rank** | Launch rank of the volume leader | Feeds "first ≠ winner" |
| **Leader / trending / listed share** | Share of wave reported 24h volume | Who got the trading |
| **Listing state** | One of the three states in §2 | "Which one did CoinGecko list?" |
| **Address-similar mints** | Wave mints whose first 4 AND last 4 characters (case-sensitive) match another wave mint. Launchpad vanity suffixes (`pump`, `bonk`, `moon`, `BAGS`, …) are excluded, using a suffix list learned from the sweep. | Native Solana signal: copies now mimic the address, not just the name |
| **Address control** | The same test on an equal-sized random sample of unrelated sweep mints from the same hours | Shows the match isn't chance |
| **Exit pattern** | Share of wave mints with peak reserve ≥ $1k whose reserve is now < $100 ("liquidity gone"), plus day-1 volume retention (volume in the second 24h ÷ the first 24h, from hourly pool OHLCV) | How copies fade, with one rule for every venue |
| **Wash flag** (secondary) | Pools where `transactions.h1` trades per `unique_traders` > 100, or 24h volume > $1M with fewer than 50 holders | Lets us say "reported volume" with evidence. Never a headline. |

Daily, across all waves (leaderboard and index points):
- **Swarm rate:** share of trending tokens whose wave has N ≥ 5.
- **Median wave size.**
- **First ≠ winner rate:** share of waves where the leader's launch rank > 1. Also the median leader rank.
- **Unlisted share:** share of trending-list reported volume sitting in unlisted same-name mints.
- **Address-mimicry rate:** share of waves with at least one address-similar pair.

**Weekly Namesake Index:** the five daily series above, plus a 7-day rollup and week-over-week change. The index starts on the first day of collection. The site says so and does not backfill trending history it never saw.

**Drill-down only, not headline:** where a wave mint's pool is on PumpSwap or Meteora DAMM v2, the detail view lists its `liquidity_events` with tx hashes. Fewer than a third of swarm pools are covered, so this never feeds a headline.

---

## 4. Data pipeline

### 4.1 Architecture

```
GitHub Actions (cron, every 6h + daily job)          Static site (Astro on Vercel)
┌───────────────────────────────────────────┐         ┌──────────────────────────────┐
│ npm run census                            │  git    │ reads data/*.json at build   │
│  1 trigger   trending_pools p1–3          │ commit  │ /            today           │
│  2 sweep     megafilter new pools         │ ──────▶ │ /n/[slug]/[date] card        │
│  3 enumerate search/pools to exhaustion   │         │ /leaderboard /index /method  │
│  4 enrich    token info, pools/multi      │         │ /verify   /embed/[slug]      │
│  5 metrics   waves, address scan, exits   │         │ OG PNGs built with satori    │
│  6 write     data/census/…json            │         └──────────────────────────────┘
│ npm run daily (00:30 UTC)                 │
│  7 aggregate daily + weekly index         │──▶ Solana mainnet: Memo tx with the day's hash
│  8 anchor    memo tx                      │
│  9 media     thread.txt + clip.mp4        │──▶ data/media/<date>/
└───────────────────────────────────────────┘
```

- **One language:** TypeScript on Node 22, for the pipeline, site, OG images and the memo.
- **No server holds the key at request time.** The key lives only in GitHub Actions secrets and in local `.env` (gitignored). The site is static, which the FAQ allows, and it needs no CORS proxy.
- **The archive is the state.** Each run reads the previous snapshots from `data/` and writes new ones. The only extra state is a compact rolling **name index** of new mints from the sweep: `data/index/new-mints-<date>.ndjson.gz`, 7-day window. It holds only mint, normalized name and symbol, first pool time, dex and pool address. These are onchain facts, not CoinGecko metrics.
- **After 31 Dec (key expiry):** the site keeps serving the archive and shows an "archive mode, last run <date>" banner. This earns the +3 cached-snapshot modifier.

### 4.2 Steps and endpoints

All calls use `https://pro-api.coingecko.com/api/v3` with header `x-cg-pro-api-key`. They go through one client with:
- a token-bucket limiter at 400 rpm (under the 500 cap, leaving room for retries);
- retry with backoff on 429/5xx;
- a call log of time, path, status and credits (never the key);
- zod validation of the fields we rely on.

| Step | Endpoint | Params | What we take |
|---|---|---|---|
| 1 Trigger | `/onchain/networks/solana/trending_pools` | `include=base_token`, pages 1–3 | Base mints, names, symbols. Major and quote tokens are dropped (wSOL, USDC, USDT, and tokens listed more than 30 days ago that have no T1 wave). |
| 2 Sweep | `/onchain/pools/megafilter` | `networks=solana`, `sort=pool_created_at_desc`, `include=base_token`. Page back until `pool_created_at` is older than the last sweep minus 30 min. | Every new pool's base mint, name, symbol and created time. Appended to the name index. |
| 3 Enumerate | `/onchain/search/pools` | `query=<name>` and, if it differs, `query=<symbol>`; `network=solana`, `include=base_token` | Every T1/T2 mint, its pools, `coingecko_coin_id`, volume, reserve, `unique_traders`. Stop after **2 pages in a row with no new T1 mint**, or an empty page, or the 60-page cap. Record `pages_read` and `stop_reason`. |
| 3b Cross-check | (local) | | The name index is grouped by normalized name. **Overlap** = T1 mints found by both sources ÷ the union. Mints found only by the sweep are added to the wave. |
| 4 Enrich | `/onchain/networks/solana/tokens/{mint}/info` | Only for the trigger mint, the leader, launch rank 1, listed mints and address-similar mints (about 5 per wave) | `gt_verified`, `holders.count`, `coingecko_coin_id`, launchpad fields |
| 4b Enrich | `/onchain/networks/solana/pools/multi/{addrs}` | Up to 30 per call; pools of sweep-only mints | Volume, reserve, created time |
| 4c Listing | `/coins/list?include_platform=true` (once a day, cached) and `/coins/{id}` for listed namesakes | | Platform-address check for the listing state; namesake activity |
| 5 Exit | `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | Daily job, 3 per wave: trigger, leader, first | Day-1 retention. Reserve now comes from step 3 data. |
| 5b Drill-down | `/onchain/networks/solana/pools/{pool}/liquidity_events` | Daily, PumpSwap and DAMM v2 pools of the top 10 waves only | Tx-hash list for the detail view |

### 4.3 Credit budget (1 credit per REST call)

| Item | Calls |
|---|---|
| Trigger | 3 per run |
| Sweep | ~300–400 per run (estimate: ~25k Solana launches a day ≈ 6k per 6h ≈ 300 pages of 20). Day 0 checks this. |
| Enumerate | ~30 names × 1–2 queries × ~8 pages ≈ 480 per run |
| Enrich | ~150 per run |
| Per run | **≈ 1,000** |
| Per day (4 runs + daily job ~150) | **≈ 4,200** |
| 13 → 31 Dec (19 days) | **≈ 80k** |
| Development, Day-0 checks, reruns | ≈ 50k reserve |
| **Total** | **≈ 130k of 500k.** If the sweep turns out bigger, there's room to run it every 3h. |

If the 60-page cap is hit for a name, the card says "≥N (search capped at 60 pages)". The cap protects the budget and the honesty rule.

### 4.4 Snapshot shape (`data/census/<date>/<HHmm>.json`, abbreviated)

```jsonc
{
  "run": { "at": "2026-12-13T06:00:00Z", "credits": 1012, "schema": 1 },
  "waves": [{
    "slug": "mooncat",
    "name": "MOONCAT", "symbol": "MOONCAT",
    "trigger_mint": "HrXV…", "first_trended_at": "2026-12-11T…",
    "n": 86, "n_is_floor": true,
    "enumeration": { "pages_read": 23, "stop_reason": "two_empty_pages", "sweep_overlap": 0.91 },
    "burst_60m": 31, "median_gap_s": 184,
    "trending_rank": 5, "leader_rank": 7,
    "listing": { "state": "listed-namesake-inactive", "coin_id": "mooncat", "mint": "FNP2…", "launched": "2025-06-…" },
    "shares": { "leader": 0.19, "trending": 0.114, "listed": 0.0 },
    "volume_reported_24h_usd": 47800000,
    "address_similar": { "groups": [{ "prefix": "4Hn2", "suffix": "xP7a", "mints": ["…","…","…"] }], "control_pairs": 0, "control_n": 86 },
    "exit": { "liquidity_gone_share": 0.42, "d1_retention_median": 0.08 },
    "wash_flags": 12,
    "mints": [{ "mint": "…", "launched": "…", "rank": 1, "dex": "pump-fun", "vol_share": 0.01, "listed": false, "gt_verified": false, "addr_similar": false, "exited": true }],
    "older_namesakes": [{ "mint": "FNP2…", "coin_id": "mooncat", "launched": "2025-06-…" }]
  }]
}
```

The numbers above are **placeholders** that show the shape. They are not results.

Snapshots hold derived metrics, mints, names and timestamps. They never hold raw API responses, which follows CoinGecko's no-redistribution terms.

---

## 5. Solana integration

1. **Mint-address mimicry (core).** The address-similar metric in §3 is analysis of Solana mint addresses themselves.
   - A case-sensitive base58 match on 4+4 characters has odds of about 1 in 58⁸ per pair.
   - The control sample makes the point visually.
   - The card shows the addresses with the matching characters highlighted, each linked to Solscan.
2. **Daily memo anchor (core).**
   - At 00:30 UTC the daily job hashes the day's canonical JSON bundle with SHA-256.
   - It writes `namesake:v1:<date>:sha256:<hex>` through the SPL Memo program on mainnet, from a dedicated project keypair. The fee is ~0.000005 SOL a day.
   - The `/verify` page lists anchors. A **Verify** button re-hashes the published JSON in the browser and compares it with the memo fetched from a public RPC.
   - Writers can cite "per Namesake, anchored in tx …".
3. **Solscan links on every mint and every anchor (core).**
4. **RPC enrichment (stretch).**
   - Confirm launch order using each mint's first signature.
   - Compare Metaplex metadata URI and update authority across a wave, framed as "same metadata kit", never naming wallets.

There is no swap Blink and no wallet connect, which keeps it in Analytics.

---

## 6. Product: pages and UI

Every data screen carries **"Data by CoinGecko API"**, plus "On-chain data provided by GeckoTerminal", each linked to its site with the official logo, next to the data. This also applies to OG images, embeds and the video end card.

| Route | Content |
|---|---|
| `/` **Today** | A hero headline built from the biggest wave of the latest run, e.g. "≥N MOONCAT tokens in 23h. CoinGecko lists one: an unrelated 2025 token." Below it, a grid of today's census cards (top 12 by N), an index strip (5 KPIs with 7-day sparklines), and a "last run" timestamp. |
| `/n/[slug]/[date]` **Census card** | <ul><li>Headline.</li><li>Stat row: ≥N, burst, trending rank, leader rank, listing state.</li><li>**Launch timeline:** a strip plot of every mint's launch time. Dot size is reported volume. Listed and unlisted get different colours. The trending mint, leader and address-similar mints are ringed.</li><li>Volume share bar.</li><li>Address panel with matched characters highlighted, plus the control.</li><li>Exit panel.</li><li>Older namesakes.</li><li>Method box: pages read, sweep overlap, stop reason, "counts are floors".</li><li>Share row: post to X, copy embed, download PNG.</li></ul> |
| `/leaderboard` | Today's waves, sortable: name, ≥N, burst, median gap, trending rank, leader rank, listing state, address-similar count, liquidity-gone share. Has a date picker over the archive. |
| `/index` | The weekly Namesake Index: 5 time series, with a note on the start date. |
| `/method` | §2 and §3 in plain English, the language policy, known limits, and the endpoint list. |
| `/verify` | Memo anchors with in-browser verification. |
| `/embed/[slug]` | A compact iframe card for newsletters, with timestamp and attribution. |
| `/media/[date]` | The day's thread text, an X intent button and the MP4. |

**Design:** dark, editorial and data-first, closer to a newsroom graphic than a trading terminal. One accent colour for "listed", neutral grey for "unlisted", and a warning hue only for address-similar. Charts are hand-built SVG or Observable Plot. Mobile layout comes first for the card page, since that's what gets shared.

---

## 7. Media layer (folded in from Long Tail Tape)

- **Daily thread draft.**
  - Built only from template plus numbers (no LLM wording), so nothing can be invented.
  - Tweet 1 is the top wave's headline. Tweets 2–4 cover first ≠ winner, address mimicry and the index move. The last tweet carries the link and attribution.
  - An **X Web Intent** button pre-fills the first tweet. Nothing auto-posts, so there's no X API cost.
- **Daily clip**, 30–40 s, vertical 1080×1920, built with HyperFrames:
  - the counter ticks up to N;
  - launch dots appear on a timeline;
  - zoom on the address-similar trio;
  - index KPI;
  - end card with link and attribution.
  - It is rendered in the daily job from the snapshot JSON, so the clip is generated output, not a one-off.
- **OG image per card** (1200×630, satori + resvg) so every shared link unfurls as the card.

If time runs short, cut the clip first. The thread and OG cards stay.

---

## 8. Repo layout

```
namesake/
  pipeline/
    client.ts        rate-limited CoinGecko client, call log, zod schemas
    normalize.ts     NFKC/casefold/zero-width, tiering
    trigger.ts sweep.ts enumerate.ts enrich.ts
    waves.ts         wave building, listing state, ranks, shares
    address.ts       prefix/suffix scan, vanity-suffix learning, control
    exit.ts          reserve rule, OHLCV retention, liquidity_events drill-down
    aggregate.ts     daily + weekly index
    anchor.ts        SHA-256 + SPL Memo tx
    media/           thread.ts, clip/ (HyperFrames composition), og.tsx
    run.ts daily.ts  entry points
  site/              Astro app (pages from §6)
  data/              census/, daily/, index/, anchors/, media/ (committed by Actions)
  test/fixtures/     recorded responses (MOONCAT p1/2/3/5/10, Punch, Koji from research)
  .github/workflows/ census.yml (cron 0 */6 * * *), daily.yml (30 0 * * *)
  .env.example       COINGECKO_API_KEY=  SOLANA_RPC_URL=  ANCHOR_KEYPAIR_B58=
  README.md
```

**Tests** (vitest, run in CI):
- normalization edge cases;
- tiering;
- wave windowing;
- listing-state rules, including the MOONCAT inactive-namesake case;
- address scan vs control;
- the enumeration stop rule;
- a language-policy lint that fails the build if a banned word appears in templates.

---

## 9. Day-0 checks (need the Analyst key; go/no-go)

Run these before writing pipeline code. Each takes a few calls; the total is under 300 credits.

| # | Check | Pass | If it fails |
|---|---|---|---|
| 1 | Search paging past page 10 for "mooncat" or today's hottest name | Page 11+ returns 200; we find where T1 matches run out | Sweep becomes the primary source; search tops it up |
| 2 | Megafilter `sort=pool_created_at_desc` on Solana | Includes pump-fun bonding-curve pools, `include=base_token` carries name, symbol and `coingecko_coin_id`, and paging reaches 6h back | Use `new_pools` paging instead; measure its depth |
| 3 | Search ↔ sweep overlap on one live wave | Overlap ≥ 80% | Publish overlap prominently and keep "≥N" everywhere |
| 4 | Token info across launchpads (pump-fun, PumpSwap, DBC, Launchlab) | `gt_verified`, `holders.count` and launchpad fields present | Drop the holder-based wash flag; keep the `unique_traders` one |
| 5 | `liquidity_events` on the PETA and PUNCH pools | Matches the chain decode (PETA: 199 SOL in, 262.18 out; PUNCH: 200 in, 345.55 out) | Drop the drill-down; the exit rule doesn't need it |
| 6 | Hourly OHLCV for dead pools back to launch | Present | Day-1 retention from snapshots only, starting on collection day |
| 7 | Credit use per call | 1 credit per REST call | Re-budget §4.3 |
| 8 | **Re-derive the MOONCAT headline** (N, burst, trending rank, address trio) | Numbers recorded with method stats | Use whatever is true. The demo leads with today's biggest wave instead. |

---

## 10. Build plan

Collection should start as early as possible, because every day running is a point on the index.

| When | Work | Done when |
|---|---|---|
| **12 Dec** (today) | <ul><li>Day-0 checks.</li><li>Scaffold the repo.</li><li>Client, normalize, trigger, sweep, enumerate.</li><li>Fixture tests.</li></ul> | `npm run census` writes a real snapshot locally |
| **13 Dec** | <ul><li>Waves, listing state, address scan, exit rule.</li><li>Actions cron live, so collection starts.</li><li>Site: Today, card page, leaderboard.</li></ul> | Snapshots land every 6h; the card page renders real data |
| **14 Dec** | <ul><li>Daily aggregate and index page.</li><li>Memo anchor and verify page.</li><li>OG images, embed, method page.</li><li>Thread and X intent.</li><li>Clip template.</li></ul> | First mainnet anchor verified in the browser; first thread generated |
| **15 Dec, by 18:00 UTC** | <ul><li>Polish and mobile pass.</li><li>README.</li><li>Screenshots.</li><li>Record the demo video.</li><li>Deploy.</li><li>Submit, leaving 6h of buffer.</li></ul> | Submission accepted on Earn |

**Cut order if needed:**
1. MP4 clip
2. RPC enrichment
3. `liquidity_events` drill-down
4. T2/T3 tiers
5. Embed

Keep at all costs: honest enumeration, the card page, the leaderboard, address mimicry, the memo anchor and attribution.

---

## 11. Demo video (≤ 3:00)

| Time | Scene |
|---|---|
| 0:00–0:20 | **Hook.** Solana trending list on GeckoTerminal. "Which MOONCAT is the real one?" Scroll GeckoTerminal search: page after page of identical names. |
| 0:20–0:55 | **Census card.** "≥N MOONCAT tokens in 23h · X in the first hour · CoinGecko lists one: an unrelated 2025 token · the trending one was the #Y to launch." The launch timeline animates. Point to the method box: pages read, sweep overlap. |
| 0:55–1:25 | **Twist.** The address panel: three tokens share `4Hn2…xP7a`. "Copies now mimic the address, not just the name." Show the control: no such matches among unrelated mints. |
| 1:25–2:00 | **Leaderboard and dynamics.** Today's waves. "The first isn't the winner": median leader rank. The exit panel. |
| 2:00–2:30 | **Index and media.** The weekly index chart. The auto-generated thread with its X intent, and the clip, with attribution. |
| 2:30–3:00 | **Trust.** `/verify`: re-hash in the browser, then the memo tx on Solscan. The README run command. "Every number is a floor, and we tell you how deep we looked." |

All figures in the video come from the live snapshot on recording day.

---

## 12. README (submission requirements mapped)

- What it is (one paragraph), plus the difference from doppelmint in one line: "brand watchlist vs population census of leaderless swarms". Credit Mobula `isOGCoin` as prior art for first-of-name.
- Live demo link · video link · screenshots (4: Today, card, address panel, verify).
- **Setup:**
  - `cp .env.example .env`
  - `npm i`
  - `npm run census` (one run, ~1k credits)
  - `npm run dev`
  - A `--fixtures` flag runs entirely on recorded data, with no key needed, so a judge can run it after 31 Dec.
- **How the CoinGecko API is used:** the endpoint table from §4.2, Analyst-only reach (deep search paging, megafilter, `liquidity_events`), and the credit budget.
- **How Solana is used:** §5.
- Method and limits, with a link to `/method`.
- Built from 12 Dec 2026 (all new work).
- Attribution.

---

## 13. Risks

| Risk | Mitigation |
|---|---|
| Search depth or megafilter behave differently from the docs | Day-0 checks 1–3 before any pipeline code; two-source enumeration; "≥N" with method stats |
| A judge checks GeckoTerminal and finds more mints than we show | Counts are labelled floors, and we show pages read and overlap. Being honest about depth is part of the pitch. |
| Defamation / "you called my token a fake" | Language policy plus lint; no wallets named; evidence rule on every card |
| doppelmint seen by the same judges | Different unit (population vs brand list), the leaderless-swarm and address-mimicry findings, and a one-line README contrast |
| Reported volume is wash-inflated | Counts and timing lead; volume is labelled "reported" and has wash flags |
| Key leak (disqualifier) | Key only in Actions secrets and gitignored `.env`; the call log never records headers; secret scanning on the repo; a pre-commit grep for the key prefix |
| Data terms | Derived metrics only; no raw dumps; attribution everywhere |
| Index has only 3–4 days by submission | Say so on `/index`. The archive keeps growing through judging (results 22 Dec). |
| Actions cron delays (can drift 5–20 min) | Fine for 6h runs; the timestamp shown is the actual run time |

---

## 14. What I need from you to start building

1. **The Analyst API key.** Paste it in chat once and I'll write it to a gitignored `.env` without echoing it. Or create `.env` yourself with `COINGECKO_API_KEY=…`. Needed for Day-0 checks.
2. **Repo and hosting.** A public GitHub repo under your account (gh is signed in as `Pavilion-devs`) and Vercel for the site. I'll set the key as an Actions secret, never in code.
3. **Anchor wallet.** I'll generate a fresh keypair just for memos. You send it ~0.01 SOL yourself, which covers years of daily memos. Until then we anchor on devnet.
