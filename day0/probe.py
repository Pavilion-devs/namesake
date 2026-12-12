"""Day-0 probes against the CoinGecko Analyst API.

Usage: python3 day0/probe.py <check> [args]
Reads COINGECKO_API_KEY from the environment (never printed).
Raw responses go to day0/raw/ (gitignored). Call log omits headers.
"""
import json, os, sys, time, unicodedata, urllib.parse, urllib.request, urllib.error
from collections import Counter, defaultdict
from datetime import datetime, timezone

BASE = "https://pro-api.coingecko.com/api/v3"
ROOT = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(ROOT, "raw")
os.makedirs(RAW, exist_ok=True)
KEY = os.environ.get("COINGECKO_API_KEY")
if not KEY:
    sys.exit("COINGECKO_API_KEY not set")

_last = [0.0]


def get(path, params=None, tag=None):
    qs = ("?" + urllib.parse.urlencode(params)) if params else ""
    url = BASE + path + qs
    wait = 0.16 - (time.time() - _last[0])  # ~375 rpm ceiling
    if wait > 0:
        time.sleep(wait)
    for attempt in range(5):
        _last[0] = time.time()
        req = urllib.request.Request(url, headers={"x-cg-pro-api-key": KEY, "accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                status, body = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, body = e.code, e.read()
        except Exception as e:  # network
            status, body = 0, str(e).encode()
        with open(os.path.join(RAW, "calls.log"), "a") as f:
            f.write(f"{datetime.now(timezone.utc).isoformat(timespec='seconds')}\t{status}\t{path}{qs}\n")
        if status in (429, 500, 502, 503, 504, 0):
            time.sleep(2 ** attempt)
            continue
        break
    try:
        data = json.loads(body)
    except Exception:
        data = {"_raw": body[:500].decode(errors="replace")}
    if tag:
        with open(os.path.join(RAW, tag + ".json"), "w") as f:
            json.dump(data, f)
    return status, data


ZW = dict.fromkeys(map(ord, "​‌‍﻿"))


def norm(s):
    s = unicodedata.normalize("NFKC", s or "").translate(ZW).casefold()
    return " ".join(s.split())


def tokens_by_id(d):
    return {i["id"]: i["attributes"] for i in d.get("included", []) if i.get("type") == "token"}


def pools_with_base(d):
    toks = tokens_by_id(d)
    out = []
    for p in d.get("data", []) or []:
        bid = p["relationships"]["base_token"]["data"]["id"]
        dex = p["relationships"].get("dex", {}).get("data", {}).get("id")
        out.append((p["attributes"], toks.get(bid, {}), dex))
    return out


# ---------------------------------------------------------------- checks

def credits(label):
    s, d = get("/key")
    print(f"[credits {label}] used={d.get('current_total_monthly_calls')} remaining={d.get('current_remaining_monthly_calls')}")
    return d.get("current_total_monthly_calls")


def trending():
    rows = []
    for page in (1, 2, 3):
        s, d = get("/onchain/networks/solana/trending_pools", {"include": "base_token", "page": page}, f"trending_p{page}")
        for a, t, dex in pools_with_base(d):
            rows.append((t.get("name"), t.get("symbol"), t.get("address"), a.get("pool_created_at"), dex,
                         t.get("coingecko_coin_id"), float(a["volume_usd"]["h24"] or 0)))
    seen = set()
    for r in rows:
        if r[2] in seen:
            continue
        seen.add(r[2])
        print(f"{r[0]!r:32} {r[1]!r:14} {r[2][:6]}… created={r[3]} dex={r[4]} cg={r[5]} vol24=${r[6]:,.0f}")


def search(name, symbol=None, cap=60):
    """Check 1: page search to exhaustion; count exact name+symbol (T1) mints."""
    symbol = symbol or name
    nn, ns = norm(name), norm(symbol)
    t1 = {}
    t2 = set()
    empty_streak = 0
    page = 0
    stop = "cap"
    for page in range(1, cap + 1):
        s, d = get("/onchain/search/pools", {"query": name, "network": "solana", "include": "base_token", "page": page},
                   f"search_{nn.replace(' ', '_')}_p{page}")
        if s != 200:
            stop = f"http_{s}"
            print(f"page {page}: HTTP {s} {str(d)[:200]}")
            break
        pools = pools_with_base(d)
        if not pools:
            stop = "empty_page"
            break
        new = 0
        for a, t, dex in pools:
            mint = t.get("address")
            if norm(t.get("name")) == nn and norm(t.get("symbol")) == ns:
                rec = t1.setdefault(mint, {"mint": mint, "first_pool": a["pool_created_at"], "cg": t.get("coingecko_coin_id"),
                                          "vol": 0.0, "pools": 0, "dexes": set()})
                if rec["pools"] == 0:
                    new += 1
                rec["pools"] += 1
                rec["vol"] += float(a["volume_usd"]["h24"] or 0)
                rec["dexes"].add(dex)
                if a["pool_created_at"] < rec["first_pool"]:
                    rec["first_pool"] = a["pool_created_at"]
            elif norm(t.get("symbol")) == ns:
                t2.add(mint)
        print(f"page {page}: {len(pools)} pools, +{new} new T1 (total {len(t1)})")
        empty_streak = empty_streak + 1 if new == 0 else 0
        if empty_streak >= 2:
            stop = "two_pages_no_new_t1"
            break
    mints = sorted(t1.values(), key=lambda r: r["first_pool"])
    for r in mints:
        r["dexes"] = sorted(x for x in r["dexes"] if x)
    out = {"name": name, "symbol": symbol, "pages_read": page, "stop_reason": stop, "t1": len(mints), "t2": len(t2), "mints": mints}
    with open(os.path.join(ROOT, "raw", f"census_{nn.replace(' ', '_')}.json"), "w") as f:
        json.dump(out, f, indent=1)
    print(json.dumps({k: v for k, v in out.items() if k != "mints"}))
    return out


def megafilter(hours=6, max_pages=400):
    """Check 2: sweep newest Solana pools; measure depth, fields, launchpad coverage."""
    dex_count = Counter()
    mints = {}
    oldest = None
    fields_seen = None
    stop = "max_pages"
    now = datetime.now(timezone.utc)
    for page in range(1, max_pages + 1):
        s, d = get("/onchain/pools/megafilter", {"networks": "solana", "sort": "pool_created_at_desc",
                                                 "include": "base_token", "page": page},
                   f"mega_p{page}" if page in (1, 2, 50, 100, 200) else None)
        if s != 200:
            stop = f"http_{s}: {str(d)[:200]}"
            break
        pools = pools_with_base(d)
        if not pools:
            stop = "empty_page"
            break
        if fields_seen is None:
            fields_seen = sorted(pools[0][1].keys())
            print("base_token fields:", fields_seen)
            print("pool attr keys:", sorted(pools[0][0].keys()))
        for a, t, dex in pools:
            dex_count[dex] += 1
            m = t.get("address")
            if m and m not in mints:
                mints[m] = {"mint": m, "name": t.get("name"), "symbol": t.get("symbol"), "created": a["pool_created_at"], "dex": dex,
                            "pool": a.get("address")}
            oldest = a["pool_created_at"]
        age_h = (now - datetime.fromisoformat(oldest.replace("Z", "+00:00"))).total_seconds() / 3600
        if page % 25 == 0:
            print(f"page {page}: oldest {oldest} ({age_h:.2f}h back), {len(mints)} mints")
        if age_h >= hours:
            stop = f"reached_{hours}h"
            break
    print(f"stop={stop} pages={page} mints={len(mints)} oldest={oldest}")
    print("dex mix:", dex_count.most_common(15))
    with open(os.path.join(RAW, "sweep_index.json"), "w") as f:
        json.dump(list(mints.values()), f)


def overlap(name, symbol=None):
    """Check 3: compare search census vs sweep index for a name."""
    symbol = symbol or name
    nn, ns = norm(name), norm(symbol)
    sweep = json.load(open(os.path.join(RAW, "sweep_index.json")))
    census = json.load(open(os.path.join(RAW, f"census_{nn.replace(' ', '_')}.json")))
    oldest = min(m["created"] for m in sweep)
    sw = {m["mint"] for m in sweep if norm(m["name"]) == nn and norm(m["symbol"]) == ns}
    se = {m["mint"] for m in census["mints"] if m["first_pool"] >= oldest}
    both = sw & se
    union = sw | se
    print(f"window since {oldest}: sweep={len(sw)} search={len(se)} both={len(both)} "
          f"overlap={len(both)/len(union) if union else float('nan'):.2f} sweep_only={len(sw-se)} search_only={len(se-sw)}")


def tokeninfo(*mints):
    """Check 4."""
    for m in mints:
        s, d = get(f"/onchain/networks/solana/tokens/{m}/info", None, f"info_{m[:8]}")
        a = (d.get("data") or {}).get("attributes", {})
        print(m[:8], s, {k: a.get(k) for k in ("name", "symbol", "coingecko_coin_id", "gt_verified", "gt_score", "holders",
                                               "launchpad_details", "developer_address", "mint_authority")})


def multi(*mints):
    s, d = get(f"/onchain/networks/solana/tokens/multi/{','.join(mints)}", {"include_composition": "false"}, "tokens_multi")
    print("tokens/multi", s, "n=", len(d.get("data", []) or []))
    if d.get("data"):
        print("attr keys:", sorted(d["data"][0]["attributes"].keys()))


def liq(pool):
    """Check 5."""
    s, d = get(f"/onchain/networks/solana/pools/{pool}/liquidity_events", None, f"liq_{pool[:8]}")
    print(pool[:8], s, json.dumps(d)[:1500])


def ohlcv(pool):
    """Check 6."""
    s, d = get(f"/onchain/networks/solana/pools/{pool}/ohlcv/hour", {"aggregate": 1, "limit": 1000}, f"ohlcv_{pool[:8]}")
    lst = ((d.get("data") or {}).get("attributes") or {}).get("ohlcv_list") or []
    if lst:
        ts = sorted(r[0] for r in lst)
        print(pool[:8], s, f"{len(lst)} candles from {datetime.fromtimestamp(ts[0], timezone.utc)} to {datetime.fromtimestamp(ts[-1], timezone.utc)}")
    else:
        print(pool[:8], s, str(d)[:300])


if __name__ == "__main__":
    fn = globals()[sys.argv[1]]
    args = sys.argv[2:]
    if fn in (megafilter,):
        args = [float(args[0])] if args else []
    fn(*args)
