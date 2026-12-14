import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import type { DailyPoint, WaveRecord } from "./data";
import { fmtDateShort, fmtNum, fmtPct, listingMeta, ordinal } from "./data";

const require = createRequire(import.meta.url);

let fontsCache: { name: string; data: Buffer; weight: 400 | 600 | 700; style: "normal" }[] | null = null;

function getFonts() {
  if (fontsCache) return fontsCache;
  fontsCache = [
    { name: "Newsreader", data: readFileSync(require.resolve("@fontsource/newsreader/files/newsreader-latin-600-normal.woff")), weight: 600, style: "normal" },
    { name: "IBM Plex Sans", data: readFileSync(require.resolve("@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff")), weight: 400, style: "normal" },
    { name: "IBM Plex Sans", data: readFileSync(require.resolve("@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff")), weight: 600, style: "normal" },
    { name: "IBM Plex Sans", data: readFileSync(require.resolve("@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff")), weight: 700, style: "normal" },
    { name: "IBM Plex Mono", data: readFileSync(require.resolve("@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff")), weight: 600, style: "normal" },
  ];
  return fontsCache;
}

/** Strictly ASCII + middle dot supported by Latin WOFF fonts so Satori never emits tofu boxes. */
function ogSafe(s: string): string {
  const cleaned = s
    .replace(/≥(\d[\d,]*)/g, "$1+")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/→/g, "/")
    .replace(/…/g, "...")
    .replace(/[–—]/g, "-")
    .replace(/[^\u0020-\u007E\u00B7]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Solana Token";
}

function el(type: string, style: Record<string, unknown>, ...children: unknown[]): any {
  const flat = children.flat().filter((c) => c !== null && c !== undefined && c !== false);
  const fullStyle = type === "div" && !style.display ? { display: "flex", ...style } : style;
  return { type, props: { style: fullStyle, children: flat.length === 1 ? flat[0] : flat } };
}

/** Extract the second (CoinGecko listing) sentence from a census headline cleanly. */
function listingSentence(headline: string): string {
  const idx = headline.indexOf(". ");
  return idx > 0 ? ogSafe(headline.slice(idx + 2)) : ogSafe(headline);
}

export async function renderWaveOgPng(wave: WaveRecord): Promise<Buffer> {
  const c = wave.census;
  const cur = c.current;
  const lm = listingMeta(c.listing.state);

  const waveMints = c.mints.filter((m) => m.rank != null).sort((a, b) => Date.parse(a.launched_at) - Date.parse(b.launched_at));
  const BINS = 28;
  const counts = new Array<number>(BINS).fill(0);
  if (waveMints.length) {
    const min = Date.parse(waveMints[0].launched_at);
    const max = Math.max(min + 3_600_000, Date.parse(waveMints[waveMints.length - 1].launched_at));
    for (const m of waveMints) {
      const idx = Math.min(BINS - 1, Math.max(0, Math.floor(((Date.parse(m.launched_at) - min) / (max - min)) * BINS)));
      counts[idx]++;
    }
  }
  const maxBin = Math.max(1, ...counts);
  const peakIdx = counts.indexOf(maxBin);
  const startDate = waveMints.length ? fmtDateShort(waveMints[0].launched_at) : fmtDateShort(wave.date);
  const endDate = waveMints.length ? fmtDateShort(waveMints[waveMints.length - 1].launched_at) : fmtDateShort(wave.date);

  const countText = `${cur?.n ?? 0}${c.counts.is_floor ? "+" : ""}`;
  const trendText = cur?.trending.rank ? `Trending token launched ${ordinal(cur.trending.rank)}` : "Trending token launched before wave";
  const leaderText = cur?.leader
    ? `Volume leader launched ${ordinal(cur.leader.rank)}${c.wash.leader_holders != null ? ` (${c.wash.leader_holders} holders)` : ""}`
    : "";
  const bottomFact = [trendText, leaderText].filter(Boolean).join(" · ");

  const tree = el(
    "div",
    {
      width: "1200px",
      height: "630px",
      flexDirection: "column",
      justifyContent: "space-between",
      background: "#f5f6f2",
      padding: "38px 48px",
      fontFamily: "IBM Plex Sans",
      color: "#111814",
    },
    // Top bar
    el(
      "div",
      { alignItems: "center", justifyContent: "space-between" },
      el(
        "div",
        { alignItems: "center", gap: "12px" },
        el(
          "div",
          {
            width: "36px",
            height: "36px",
            borderRadius: "9px",
            background: "#11382b",
            color: "#8dc63f",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "20px",
            fontWeight: 700,
          },
          "N",
        ),
        el("div", { fontFamily: "Newsreader", fontSize: "28px", fontWeight: 600 }, "Namesake"),
      ),
      el(
        "div",
        { alignItems: "center", gap: "10px" },
        el(
          "div",
          {
            padding: "6px 14px",
            borderRadius: "999px",
            background: lm.tone === "lime" ? "#eef7e1" : "#edf1ea",
            color: lm.tone === "lime" ? "#274b07" : "#3b4841",
            fontSize: "15px",
            fontWeight: 600,
          },
          lm.short,
        ),
        el(
          "div",
          {
            padding: "6px 14px",
            borderRadius: "999px",
            background: "#ffffff",
            border: "1px solid #dfe4db",
            fontFamily: "IBM Plex Mono",
            fontSize: "15px",
            color: "#3b4841",
          },
          `${fmtDateShort(wave.date)} 2026`,
        ),
      ),
    ),

    // Main Card — Big Count Hero + One Sentence + Dated Mini Chart + Plain Fact Line
    el(
      "div",
      {
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#ffffff",
        border: "1px solid #dfe4db",
        borderRadius: "20px",
        padding: "32px 38px",
        height: "452px",
      },
      // Hero count row (big enough to read cleanly at 500px wide on X!)
      el(
        "div",
        { alignItems: "flex-end", justifyContent: "space-between", gap: "28px" },
        el(
          "div",
          { flexDirection: "column", gap: "6px" },
          el(
            "div",
            {
              fontFamily: "IBM Plex Mono",
              fontSize: "88px",
              fontWeight: 600,
              lineHeight: 0.96,
              letterSpacing: "-0.04em",
              color: "#111814",
              borderBottom: "5px solid #8dc63f",
              paddingBottom: "6px",
              alignSelf: "flex-start",
            },
            countText,
          ),
          el(
            "div",
            { fontSize: "24px", fontWeight: 600, color: "#3b4841", marginTop: "4px" },
            `tokens named ${ogSafe(wave.displayLabel)}`,
          ),
        ),
        el(
          "div",
          {
            flexDirection: "column",
            flex: 1,
            alignItems: "flex-end",
            gap: "10px",
            paddingBottom: "4px",
          },
          el(
            "div",
            {
              fontFamily: "Newsreader",
              fontSize: "29px",
              fontWeight: 600,
              lineHeight: 1.25,
              textAlign: "right",
              color: "#111814",
            },
            listingSentence(c.headline),
          ),
          c.address?.exceeds_control &&
            el(
              "div",
              {
                padding: "5px 14px",
                borderRadius: "999px",
                background: "#fef4e4",
                border: "1px solid #f0cd94",
                color: "#7d4000",
                fontSize: "16px",
                fontWeight: 600,
              },
              `${c.address.similar_mints} look-alike contract addresses`,
            ),
        ),
      ),

      // Mini Launch Histogram + Date Range Underneath
      el(
        "div",
        { flexDirection: "column", gap: "6px" },
        el(
          "div",
          {
            alignItems: "flex-end",
            gap: "8px",
            height: "110px",
            borderBottom: "1px solid #dfe4db",
            paddingBottom: "4px",
          },
          ...counts.map((v, i) =>
            el("div", {
              flex: 1,
              height: `${Math.max(8, Math.round((v / maxBin) * 100))}px`,
              borderRadius: "5px 5px 2px 2px",
              background: i === peakIdx ? "#11382b" : v > maxBin * 0.45 ? "#8dc63f" : "#dce3d8",
            }),
          ),
        ),
        el(
          "div",
          { justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontSize: "14px", color: "#5b6961" },
          el("div", {}, startDate),
          el("div", { color: "#11382b", fontWeight: 600 }, `Peak: ${cur?.peak_hour ?? 0} launches in 1 hour`),
          el("div", {}, endDate),
        ),
      ),

      // Plain-English Fact Line
      el(
        "div",
        { fontSize: "19px", fontWeight: 600, color: "#11382b" },
        ogSafe(bottomFact),
      ),
    ),

    // Footer Attribution
    el(
      "div",
      { alignItems: "center", justifyContent: "space-between", fontSize: "15px", color: "#5b6961" },
      el("div", { fontFamily: "IBM Plex Mono" }, `${c.enumeration.pages} search pages · ${c.counts.is_floor ? "Minimum count" : "Full count"}`),
      el("div", { fontWeight: 700, color: "#11382b" }, "Data by CoinGecko API · GeckoTerminal"),
    ),
  );

  const svg = await satori(tree, { width: 1200, height: 630, fonts: getFonts() });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng());
}

export async function renderTodayOgPng(pt: DailyPoint): Promise<Buffer> {
  const top = pt.biggest[0];
  const tree = el(
    "div",
    {
      width: "1200px",
      height: "630px",
      flexDirection: "column",
      justifyContent: "space-between",
      background: "#f5f6f2",
      padding: "44px 52px",
      fontFamily: "IBM Plex Sans",
      color: "#111814",
    },
    el(
      "div",
      { alignItems: "center", justifyContent: "space-between" },
      el(
        "div",
        { alignItems: "center", gap: "14px" },
        el(
          "div",
          {
            width: "42px",
            height: "42px",
            borderRadius: "10px",
            background: "#11382b",
            color: "#8dc63f",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "24px",
            fontWeight: 700,
          },
          "N",
        ),
        el("div", { fontFamily: "Newsreader", fontSize: "34px", fontWeight: 600 }, "Namesake"),
      ),
      el(
        "div",
        { padding: "8px 16px", borderRadius: "999px", background: "#eef7e1", color: "#274b07", fontSize: "16px", fontWeight: 600 },
        `Solana Census · ${pt.date}`,
      ),
    ),

    el(
      "div",
      { flexDirection: "column", gap: "12px" },
      el(
        "div",
        { fontFamily: "Newsreader", fontSize: "48px", fontWeight: 600, lineHeight: 1.12 },
        "When a Solana token trends, dozens with the same name launch around it.",
      ),
      top &&
        el(
          "div",
          { fontSize: "22px", color: "#3b4841" },
          `Largest wave today: ${ogSafe(top.label)} (${top.n}${top.is_floor ? "+" : ""} same-name tokens)`,
        ),
    ),

    el(
      "div",
      { gap: "16px" },
      el(
        "div",
        { flex: 1, flexDirection: "column", background: "#11382b", color: "#fff", borderRadius: "16px", padding: "20px 22px" },
        el("div", { fontSize: "46px", fontWeight: 600, fontFamily: "IBM Plex Mono" }, fmtPct(pt.swarm_rate)),
        el("div", { fontSize: "15px", color: "rgba(255,255,255,0.82)", marginTop: "4px" }, "had 5+ same-name tokens"),
      ),
      el(
        "div",
        { flex: 1, flexDirection: "column", background: "#ffffff", border: "1px solid #dfe4db", borderRadius: "16px", padding: "20px 22px" },
        el("div", { fontSize: "46px", fontWeight: 600, fontFamily: "IBM Plex Mono" }, fmtNum(pt.median_wave_size)),
        el("div", { fontSize: "15px", color: "#3b4841", marginTop: "4px" }, "typical wave size"),
      ),
      el(
        "div",
        { flex: 1, flexDirection: "column", background: "#ffffff", border: "1px solid #dfe4db", borderRadius: "16px", padding: "20px 22px" },
        el("div", { fontSize: "46px", fontWeight: 600, fontFamily: "IBM Plex Mono" }, fmtPct(pt.unlisted_share, 1)),
        el("div", { fontSize: "15px", color: "#3b4841", marginTop: "4px" }, "unlisted wave volume"),
      ),
      el(
        "div",
        { flex: 1, flexDirection: "column", background: "#ffffff", border: "1px solid #dfe4db", borderRadius: "16px", padding: "20px 22px" },
        el("div", { fontSize: "46px", fontWeight: 600, fontFamily: "IBM Plex Mono", color: "#7d4000" }, fmtPct(pt.wash_leader_rate)),
        el("div", { fontSize: "15px", color: "#3b4841", marginTop: "4px" }, "leader <=50 holders"),
      ),
    ),

    el(
      "div",
      { alignItems: "center", justifyContent: "space-between", fontSize: "16px", color: "#5b6961" },
      el("div", {}, "Daily census hashes anchored on Solana"),
      el("div", { fontWeight: 700, color: "#11382b" }, "Data by CoinGecko API · GeckoTerminal"),
    ),
  );

  const svg = await satori(tree, { width: 1200, height: 630, fonts: getFonts() });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng());
}
