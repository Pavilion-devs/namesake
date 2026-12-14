# Namesake: plan

> Namesake counts every Solana token that shares a trending token's exact name. It shows how fast the copies launched, which one CoinGecko lists (if any), which one got the trading, and which ones copied the contract address too.

**Hackathon:** Long Tail (CoinGecko × Superteam), Analytics, data & media track.
**Deadline:** 15 Dec 2026, 23:59:59 UTC.
**API key:** CoinGecko Analyst, valid to 31 Dec 2026. Verified 12 Dec: 500 rpm, 500k credits.
**Full spec:** `spec/namesake-spec.md`. **Engine code:** `engine/` (module map in §2.1; file names match the module names). This file is the working plan and the source of truth for order of work.

## Order of work

1. **Engine first.** The data pipeline that produces correct, honest census snapshots. No UI work until the engine produces real snapshots on a schedule.
2. **Solana anchor**, on devnet for now and mainnet later.
3. **Outputs the engine generates:** thread text, OG cards, clip. These are data products, not UI.
4. **UX discussion, then UI.** We design the experience together before building pages (see the last section).
5. **Package:** README, screenshots, video, submission.

---

## Status

- [x] Project folder, `.gitignore`, `.env` (key verified, not committed)
- [x] Public repo on GitHub (`Pavilion-devs/namesake`)
- [x] Day-0 checks (§1): **GO**. See `day0/RESULTS.md`.
- [x] Engine v1 (§2): built in `engine/`, 24 tests, live runs on 12 Dec (sweep ~4 min/h, census 56 names in ~3 min for ~720 credits)
- [x] Devnet memo anchor (§4): first devnet anchor verified on-chain for `2026-12-12` (slot `532298138`)
- [x] **Urgent — Engine v2 audit fixes (§2.5):**
  - [x] Fix `waves.ts` / `trigger.ts` post-enumeration `established` check + `wave_context` (`in-wave` vs `older-trending-swarmed`)
  - [x] Add `trending_not_first_rate`, `first_not_winner_no_wash_rate`, `wash_leader_rate`, and `wash_leader_volume_share` to `aggregate.ts`
  - [x] Fix `address.ts` partial-match drop bug + 50-draw bootstrap control with empirical `p_value`
  - [x] Add `redact.ts` display-layer slur/profanity moderation (`display_safe`, `display_label`) so UI/threads stay brand-safe while counts stay exact
  - [x] Fix edge cases in `normalize.ts`, `client.ts`, `sweep.ts`, `enumerate.ts`
  - [x] Add `--fixtures` keyless replay mode in `run-census.ts`
  - [x] Add native Solana RPC forensics (`solana-forensics.ts`): Metaplex + Token-2022 TLV metadata URI matching + SPL mint/freeze authority check on look-alike & key mints
- [x] **Urgent — Workflow hardening (§3):**
  - [x] Harden GitHub Actions workflows (fail on exhausted push retry, remove unused anchor secret from sweep/census, add thread gen to daily)
- [x] **Urgent — Live collection (§3):** `COINGECKO_API_KEY` and `ANCHOR_KEYPAIR_B58` Actions secrets configured; live `sweep` dispatched on 13 Dec
- [x] Generated outputs (§5): `thread.ts` daily X thread + Web Intent (**done**), Satori + Resvg 1200×630 OG PNG cards (`/og/today.png` + `/og/[slug].png`, **done**), clip (stretch / cut first)
- [x] UX + UI (§6): Direction B editorial data-desk redesign complete (all P1, P2, and P3 items from `ui-fix-list.md` except mainnet memo funding): Newsreader + IBM Plex Sans/Mono typography, WCAG AA contrast + focus rings, story-first Today page with front-door name/mint lookup & Today in one post, on-chart labelled timelines with 44px tap targets, mutually exclusive 100% volume bar, "The four tokens that matter", neutral terminology ("wave" everywhere), mobile drawer + sticky search, shared 0–100% Weekly comparison + table deltas, shortened Verify hashes/signatures + 12 Dec partial-day label, redesigned big-count Satori OG cards, and 404 page
- [ ] **Final before submission:** fund mainnet anchor wallet (~0.01 SOL) & switch `SOLANA_CLUSTER=mainnet-beta`, deploy live on Vercel, README "Judges: 3-minute tour" + screenshots + ≤3-min demo video, submit on Earn by 15 Dec 18:00 UTC

---

## 1. Day-0 checks (go/no-go, before engine code)

Script: `day0/probe.py`. Results go in `day0/RESULTS.md`. Raw responses go in `day0/raw/` and are gitignored.

| # | Check | Pass | If it fails |
|---|---|---|---|
| 1 | Search paging past page 10 for a hot name | Page 11+ returns data; we find where exact matches run out | The sweep becomes the primary source |
| 2 | Megafilter `sort=pool_created_at_desc` on Solana | Includes pump-fun bonding-curve pools; `include=base_token` gives name, symbol and `coingecko_coin_id`; paging reaches 6h back | Use `new_pools` paging |
| 3 | Search ↔ sweep overlap on one live wave | ≥ 80% | Publish overlap and keep "≥N" everywhere |
| 4 | Token info across launchpads | `gt_verified`, `holders.count` and launchpad fields present | Drop the holder-based wash flag |
| 5 | `liquidity_events` on the PETA and PUNCH pools | Matches the chain decode (PETA: 199 SOL in / 262.18 out; PUNCH: 200 in / 345.55 out) | Drop the drill-down |
| 6 | Hourly OHLCV for dead pools back to launch | Present | Retention from our own snapshots only |
| 7 | Credits per call (`/key` before and after) | 1 credit per call | Re-budget |
| 8 | Re-derive the MOONCAT headline | N, burst, trending rank and the address trio recorded with method stats | Lead the demo with today's biggest wave |

---

## 2. Engine

**Stack:** TypeScript on Node 20+, run with `tsx`; `zod` for response checks; `vitest` for tests. No framework.

**Commands:**
- `npm run sweep`: hourly sweep of new Solana pools into the rolling name index, plus `data/rising.json`.
- `npm run census`: one full census of the trending list. Options: `--only=mooncat`, `--limit=5`.
- `npm run daily -- <date>`: daily point, index, devnet memo anchor (`--no-anchor` to skip).
- `npm run anchor -- <date>`: re-run just the anchor.

**Learned while building (12 Dec):**
- A pump.fun grinder makes mint addresses starting `28…`/`28j…` about 6× more often than chance. These are excluded like the `…pump` suffix.
- Look-alike addresses are reported only when there are ≥3 AND more than twice the control sample. On 12 Dec only MOONCAT passed: 13 vs 0.
- An exact count (no "≥") needs search to run out naturally AND ≥10 sweep-window tokens agreeing ≥95%.
- Scattered one-off launches don't count as earlier swarms; a previous wave needs ≥5 tokens.
- Some pools return `unique_traders: null`, so pools are validated one at a time.

### 2.1 Modules (build in this order)

| # | Module | In → Out | Done when |
|---|---|---|---|
| E1 | `client.ts` | path + params → typed JSON | <ul><li>Token bucket at 400 rpm.</li><li>Retry and backoff on 429/5xx.</li><li>Call log (time, path, status), never the key.</li><li>Credit counter.</li><li>Fixture record/replay mode.</li></ul> |
| E2 | `normalize.ts` | name, symbol → keys and tier | <ul><li>NFKC, casefold, strip zero-width, collapse whitespace.</li><li>T1 = same name AND symbol; T2 = same symbol; T3 = related (stretch).</li><li>Unit-tested.</li></ul> |
| E3 | `trigger.ts` | trending_pools p1–3 → trigger tokens | <ul><li>Deduped by mint.</li><li>Majors and quote tokens dropped.</li><li>Records `first_trended_at` across runs.</li></ul> |
| E4 | `sweep.ts` | megafilter (newest first) → name index | <ul><li>Runs **hourly**, in page order, back to the last sweep minus 10 min (~90 pages, ~4 min).</li><li>Also emits a "rising swarms" list: name groups ≥ 10 in the last 6h that aren't trending yet.</li><li>Appends to `data/index/new-mints-<date>.ndjson.gz` (mint, normalized name/symbol, first pool time, dex, pool).</li><li>7-day window.</li></ul> |
| E5 | `enumerate.ts` | trigger name/symbol → all T1/T2 mints with pools | <ul><li>Pages search until 2 pages in a row add no new T1 mint, an empty page, or the 60-page cap.</li><li>Records `pages_read` and `stop_reason`.</li><li>Merges sweep-only mints.</li><li>Computes overlap.</li></ul> |
| E6 | `enrich.ts` | key mints → token info, pool data, listing | <ul><li>Token info for about 5 mints per wave.</li><li>`pools/multi` for sweep-only mints.</li><li>`/coins/list?include_platform=true`, once a day and cached, for the platform-address check.</li></ul> |
| E7 | `waves.ts` | mints → wave | <ul><li>Waves are split wherever launches pause for more than 7 days; the current wave is the one containing the trending token, and earlier waves become the "previous waves" panel.</li><li>Older namesakes split out.</li><li>Launch ranks.</li><li>Leader.</li><li>Shares.</li><li>Listing state: `listed-in-wave` / `listed-namesake-inactive` / `no-listed-mint`.</li><li>N with a floor flag.</li></ul> |
| E8 | `address.ts` | wave mints → address-similar groups | <ul><li>Case-sensitive 4-character prefix plus 4-character suffix match.</li><li>Vanity suffixes learned from the sweep are excluded.</li><li>Random control sample from the same hours.</li></ul> |
| E9 | `exit.ts` | pools → exit pattern | <ul><li>Liquidity gone: peak reserve ≥ $1k and now < $100.</li><li>Day-1 volume retention from hourly OHLCV (daily job).</li><li>`liquidity_events` drill-down for PumpSwap and DAMM v2 (stretch).</li></ul> |
| E10 | `snapshot.ts` | waves → `data/census/<date>/<HHmm>.json` + `data/latest.json` | <ul><li>Schema-versioned.</li><li>Derived data only, no raw responses.</li><li>Run metadata (credits, timings).</li></ul> |
| E11 | `aggregate.ts` | the day's snapshots → `data/daily/<date>.json`, `data/index.json` | Swarm rate, median wave size, first ≠ winner rate, unlisted share, address-mimicry rate; 7-day rollup |
| E12 | `policy.ts` + test | all generated text | Build fails on banned words: real, fake, clone, scam, impostor, rug. No wallet names. |

### 2.2 Key definitions (full detail in the spec, §2–3)

- **Wave:** T1 mints whose launches have no pause longer than 7 days and that include the trending token. Earlier waves are kept as "previous waves" (MOONCAT also swarmed in May 2026).
- **Launch burst:** the most launches inside any 60-minute window (MOONCAT: 88).
- **Launch time:** the earliest `pool_created_at` seen for the mint.
- **Counts are floors:** "≥N" unless search ran out naturally AND the sweep overlap is ≥ 95%.
- **Volume** is always "reported volume" and comes second to counts and timing.
- **Wash flag** (secondary): the volume leader's holder count from token info (MOONCAT: 57% of reported volume, 24 holders), plus `h1` trades per `unique_traders` > 100.

### 2.3 Tests

- Fixtures recorded during Day 0: MOONCAT, PUNCH, Koji, plus one fresh wave.
- Tests cover: normalization, tiering, the enumeration stop rule, wave windowing, the three listing states (MOONCAT = inactive namesake), the address scan vs the control, and the policy lint.

### 2.4 Credit budget

- Hourly sweep: ~2.2k a day.
- 4 census runs: ~600–800 each.
- Daily job: ~150.
- That is ~5.5k a day, ≈105k from 13 to 31 Dec. Plus development, about 160k of 500k in total. The engine stops a run if it passes 2,500 credits.

### 2.5 Audit fixes & engine v2 upgrades (13 Dec)

Learned from auditing the live 12 Dec snapshot (`data/latest.json`, 56 names) and benchmarking against top Analytics incumbents (`Setae`, `SHED`, `halflife`, `afterlaunch`):
- **Post-enumeration `established` & `wave_context`:** `trigger.ts` only saw the trending pool's `createdAt`, so older listed tokens with a newer pool (`Etchy`, `Catecoin`, `Fiona`) looked fresh. Now re-checked against the trending mint's earliest `launchedAt` across all pools, and each wave carries `wave_context`: `"in-wave" | "older-trending-swarmed" | "no-current-wave"`.
- **Separate wash-bot leaders from genuine "first ≠ winner":** 9 of 25 fresh waves on 12 Dec had a ≤24-holder mint leading reported volume ($1.4M–$25.4M; 18.2% of total wave volume). Daily index now tracks `trending_not_first_rate`, `first_not_winner_no_wash_rate`, `wash_leader_rate`, and `wash_leader_volume_share` alongside `first_not_winner_rate`.
- **Address mimicry + bootstrap control:** Partial prefix/suffix matches that echo a `prefix+suffix` group are no longer dropped when filtering `inBoth`; control sample upgraded from 1 draw to 50 deterministic bootstrap draws (`mean_similar`, `max_similar`, `p_value`).
- **Display moderation (`redact.ts`):** Pump.fun launches offensive/slur names daily (`data/latest.json` and `rising.json` already caught two). Every `NameCensus` and `RisingSwarm` carries `display_safe` and `display_label` so UI cards, rising lists, OG PNGs, and generated X threads stay brand-safe while aggregate counts remain 100% honest.
- **Native Solana RPC forensics (`solana-forensics.ts`):** Batch `getMultipleAccountsInfo` on mainnet RPC for look-alike address groups and key mints to extract Metaplex Token Metadata URIs (neutral `"shared metadata URI"` detection, zero wallet naming) and SPL Mint/Freeze authority status.
- **Keyless `--fixtures` mode:** `npm run census -- --fixtures` replays recorded fixtures with zero API key so judges can verify end-to-end execution anytime.
- **Instant Ticker/Mint Lookup (planned in §6 UI):** Match incumbents' interactivity with a homepage search box over census + rising + rolling 7-day sweep index (plus optional live serverless lookup).
- **Workflow hardening:** Actions push retry now exits non-zero on failure, unused anchor secret removed from `sweep.yml`/`census.yml`, and `daily.yml` also generates `data/media/<date>/thread.{json,txt}`.

---

## 3. Scheduling and archive

- GitHub Actions:
  - `sweep.yml` runs on cron `5 * * * *` (hourly);
  - `census.yml` runs on cron `0 */6 * * *`;
  - `daily.yml` runs on `30 0 * * *`.
- The key is an Actions secret named `COINGECKO_API_KEY`.
- Each run commits `data/` back to the repo. The archive is the state.
- **Start collecting as soon as E1–E10 work**, because every day collected is a point on the index.
- After 31 Dec, the site serves the archive in "archive mode".

---

## 4. Solana anchor (devnet now, mainnet later)

- `anchor.ts`:
  1. Hash the day's canonical JSON bundle with SHA-256.
  2. Write `namesake:v1:<date>:sha256:<hex>` through the SPL Memo program.
  3. Save the result to `data/anchors/<date>.json` (cluster, signature, hash).
- **Devnet:** a project keypair stored outside the repo (`keys/`, gitignored, or as an Actions secret), funded by a devnet airdrop.
- **Switching to mainnet** means changing `SOLANA_CLUSTER` and `SOLANA_RPC_URL`. The user funds the mainnet wallet with ~0.01 SOL.
- **Address mimicry** (E8) is the other Solana-native part of the engine. Solscan links are added in the UI.

---

## 5. Generated outputs (engine side of media)

- `thread.ts`: a daily thread built only from template plus numbers (no LLM wording), plus an X Web Intent URL.
- `og.tsx`: one 1200×630 PNG per wave (satori + resvg) with attribution.
- `clip/`: a 30–40 s vertical MP4 built with HyperFrames from the daily snapshot. This is cut first if time is short.

---

## 6. UX and UI (after the engine; design together first)

The user wants the UX to be very good, so we agree on it before building. Topics for that session:

- **Who lands first and what they need in 5 seconds:** a writer checking a ticker, or a curious reader from a shared link.
- **The census card:** the hero element. What does the launch timeline look like, and how is the address twist revealed?
- **Navigation:** Today, card, leaderboard, index, method, verify. Also mobile-first sharing.
- **Visual language:** a newsroom graphic, not a trading terminal; colour rules for listed, unlisted and address-similar.
- **Trust surface:** how "≥N, pages read, overlap" is shown without clutter; the verify flow.
- **Attribution placement:** "Data by CoinGecko API" + GeckoTerminal on every data screen, card, embed and video.

Candidate stack: Astro (static) reading `data/`, hosted on Vercel. To be confirmed in the UX session.

---

## 7. Package and submit

- README sections:
  - what it is, plus the contrast with doppelmint and credit to Mobula `isOGCoin`;
  - setup with `.env.example` and `--fixtures`;
  - How the CoinGecko API is used;
  - How Solana is used;
  - 2–4 screenshots;
  - built from 12 Dec.
- A demo video of 3 minutes or less (script in spec §11).
- Submit on Earn by 18:00 UTC on 15 Dec, leaving 6 hours of buffer.

## Decisions log

- 12 Dec: name **Namesake**; engine before UI; repo `Pavilion-devs/namesake` (public); memo anchor on **devnet** first, mainnet later.
- 13 Dec: engine v2 audit pass before UI — fix post-enumeration `established` + `wave_context`, split wash-leader metrics, fix address partial-match bug + 50-draw bootstrap control, add display-layer slur redaction, add Metaplex/SPL Solana RPC forensics, add `--fixtures` keyless replay and `thread.ts`, harden GitHub Actions and turn on live secrets immediately.
