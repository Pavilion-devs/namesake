# Day-0 results (12 Dec 2026, Analyst key)

**Raw responses** are in `day0/raw/`, which is gitignored and never published. **Script:** `day0/probe.py`.
All volumes are GeckoTerminal-reported and may be wash-inflated.

## Verdict: GO

| # | Check | Result | Verdict |
|---|---|---|---|
| 1 | Search paging past page 10 | MOONCAT paged to **page 34** with HTTP 200 throughout. T1 matches ran out at page 32, and pages 33–34 added none. | **Pass** |
| 2 | Megafilter new-pool sweep | `sort=pool_created_at_desc` works. `include=base_token` gives name, symbol and `coingecko_coin_id`. Pump-fun bonding curves are included (6,344 of 6,864 mints). 400 pages reached **4.4h** back, about 90 pages/h (~1,560 new mints/h, ~37k/day). Pages are slow (~2.4 s each), so the engine runs the sweep **hourly** in page order. That takes ~4 min and ~2.2k credits/day. | **Pass** |
| 3 | Search ↔ sweep overlap | In the sweep window: Heartbeat **0.92** (56 in both, 4 found only by search, 1 only by the sweep), MOONCAT **1.00** (9/9), ASTRA **1.00** (4/4). | **Pass** (≥ 0.80) |
| 4 | Token info across launchpads | `gt_verified`, `holders.count` + distribution, `launchpad_details` (graduation %, completed, migrated pool) and `developer_address` were all present for pump-fun, PumpSwap, Meteora DBC, letsbonk and DAMM v2 tokens. `tokens/multi` works (3 mints in 1 call) but does **not** return holders or `gt_verified`. | **Pass** |
| 5 | `liquidity_events` vs chain decode | Removals match exactly: PETA **262.18 SOL**, PUNCH **345.55 SOL**, same timestamps. The initial pool seed (199 / 200 SOL) is **not** returned as an "add" event. | **Partial**: fine for the drill-down, which shows removals only |
| 6 | Hourly OHLCV for dead pools | Only hours with trades come back, and `limit=1000` covers about 41 days back. That's fine for day-1/day-3 retention on current waves. May 2026 waves need daily candles or `before_timestamp`. | **Pass for current waves** |
| 7 | Credits per call | `/key` reports 1 credit per REST call. Plan "Other": 500 rpm, 500k credits. | **Pass** |
| 8 | Re-derive the MOONCAT headline | See below. The old figures were far too low. | **Done** |

## Headline numbers (12 Dec, ~12:45–13:00 UTC)

**MOONCAT** (34 search pages; stopped by the "2 pages with no new T1" rule)
- **470 tokens** with the exact name and ticker MOONCAT on Solana.
- **274 launched on 11 Dec** and 17 more by midday on 12 Dec.
- **An earlier MOONCAT wave in May 2026**: about 150 tokens over 14–31 May. Names come back.
- **Peak hour:** 88 launched within one 60-minute window. The median gap between launches in the current wave is 65 s.
- **The CoinGecko-listed MOONCAT** is `FNP2…moon` (id `mooncat`), launched 28 Jun 2025. It is `gt_verified`, with 3,747 holders. It has nothing to do with the December wave.
- **The trending MOONCAT** (`HrXV…`) is the **8th** token of the wave (counting 3 stragglers from 8–9 Dec; 5th of the 11 Dec burst). It has 3,230 holders and 4.6% of the wave's reported 24h volume.
- **The volume leader** (`9Y5s…`) launched **277th** and holds **57%** of the wave's reported 24h volume ($15.4M), but has only **24 holders**. That is a textbook wash signature.
- **Address mimicry confirmed:**
  - 3 tokens are exactly `4Hn2…xP7a`.
  - 8 start with `4Hn2`/`4hn2`.
  - 9 end with `xP7a`.
  - Two more prefix pairs (`28h9…`, `28hA…`) end with the launchpad suffix `pump`.
  - Launchpad suffix control: `pump` ×104, `ETCH` ×6, `bonk` ×3, `BAGS` ×2.
- **Venues:** PumpSwap 142, pump-fun 139, DAMM v2 40, DBC 39, other 26 (pool counts).

**Other trending names today**

| Name / ticker | Same-name tokens | Pages | Peak hour | Listed on CoinGecko | Leader launch rank |
|---|---|---|---|---|---|
| Heartbeat / BEAT | **148**, all since 05:14 UTC today | 19 | 46 | none | 28th |
| ASTRA / ASTRA | 91 (all-time) | 22 | 53 | none | 78th |
| predict / PREDICT | 25 | 7 | 10 | none | 23rd |

## What changes in the engine

1. **Launch burst = the busiest 60-minute window**, not "60 minutes after the first". Early stragglers (MOONCAT had 3 on 8–9 Dec) break the "after the first" definition.
2. **Wave segmentation by time gaps.** Split a name's tokens into waves wherever launches pause for more than 7 days. This yields the "previous waves" panel ("MOONCAT swarmed before, in May").
3. **Wash flag uses holders** from token info, called for the leader and trending token: high volume share with very few holders. This can be a headline secondary stat, worded as "the volume leader has 24 holders".
4. **Address rule:** a 4-character prefix match counts on its own. A suffix match counts only when it isn't a launchpad suffix learned from the sweep.
5. **Sweep cadence:** hourly, newest first, paged in order until it passes the previous sweep minus 10 min. In-order paging means new pools shift items onto later pages, which causes duplicates rather than gaps. Duplicates are removed by mint.
6. **New feature found: rising swarms.** Grouping the sweep by name finds swarms *before* they trend. In 4.4h: "freeze/MAYHEM" ×81, "Architect/ARCH" ×63, "猫" ×58, Heartbeat ×57, "gãto" ×53. A "forming now" list costs no extra calls.
7. **Launchpad suffix control from the sweep:** `pump` 5,083 of 6,864, `ETCH` 72, `moon` 18, `bonk` 11, `BAGS` 8, `STNK` 5.

## Credits

Day 0 used **506 credits** in total (`/key` before: 1, after: 506). Revised daily budget:
- hourly sweep ~2.2k;
- 4 census runs × ~600–800;
- daily job ~150.

That is about **5.5k/day**, so 13–31 Dec ≈ 105k. Plus development, the total is about 160k of 500k.
