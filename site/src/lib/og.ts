import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import type { DailyPoint, WaveRecord } from "./data";
import { fmtDateShort, fmtPct, listingMeta } from "./data";

const require = createRequire(import.meta.url);

let fontsCache: { name: string; data: Buffer; weight: 400 | 600 | 700; style: "normal" }[] | null = null;

function getFonts() {
  if (fontsCache) return fontsCache;
  fontsCache = [
    { name: "Inter", data: readFileSync(require.resolve("@fontsource/inter/files/inter-latin-400-normal.woff")), weight: 400, style: "normal" },
    { name: "Inter", data: readFileSync(require.resolve("@fontsource/inter/files/inter-latin-600-normal.woff")), weight: 600, style: "normal" },
    { name: "Inter", data: readFileSync(require.resolve("@fontsource/inter/files/inter-latin-700-normal.woff")), weight: 700, style: "normal" },
    { name: "JetBrains Mono", data: readFileSync(require.resolve("@fontsource/jetbrains-mono/files/jetbrains-mono-latin-600-normal.woff")), weight: 600, style: "normal" },
  ];
  return fontsCache;
}

/** Keep OG strings strictly within ASCII + middle dot supported by Inter Latin WOFF so Satori never renders missing-glyph boxes. */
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

export async function renderWaveOgPng(wave: WaveRecord): Promise<Buffer> {
  const c = wave.census;
  const cur = c.current;
  const lm = listingMeta(c.listing.state);

  // Build 28-bin launch histogram heights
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

  const badgeBg = lm.tone === "lime" ? "#eef7e1" : lm.tone === "amber" ? "#fef4e4" : "#eff2ed";
  const badgeColor = lm.tone === "lime" ? "#2c5209" : lm.tone === "amber" ? "#8a4800" : "#4b5851";

  const tree = el(
    "div",
    {
      width: "1200px",
      height: "630px",
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      background: "#f5f6f2",
      padding: "40px 48px",
      fontFamily: "Inter",
      color: "#111814",
    },
    // Top bar
    el(
      "div",
      { display: "flex", alignItems: "center", justifyContent: "space-between" },
      el(
        "div",
        { display: "flex", alignItems: "center", gap: "12px" },
        el(
          "div",
          {
            width: "38px",
            height: "38px",
            borderRadius: "10px",
            background: "#11382b",
            color: "#8dc63f",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "20px",
            fontWeight: 700,
          },
          "N",
        ),
        el("div", { fontSize: "24px", fontWeight: 700, letterSpacing: "-0.03em" }, "Namesake"),
        el("div", { fontSize: "15px", color: "#7c8a82", marginLeft: "6px" }, "Solana Same-Name Census"),
      ),
      el(
        "div",
        { display: "flex", alignItems: "center", gap: "10px" },
        el(
          "div",
          {
            padding: "6px 14px",
            borderRadius: "999px",
            background: badgeBg,
            color: badgeColor,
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
            border: "1px solid #dfe5dc",
            fontFamily: "JetBrains Mono",
            fontSize: "14px",
            color: "#4b5851",
          },
          fmtDateShort(wave.date) + " 2026",
        ),
      ),
    ),

    // Main Card
    el(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#ffffff",
        border: "1px solid #dfe5dc",
        borderRadius: "22px",
        padding: "32px 36px",
        height: "445px",
      },
      // Headline
      el(
        "div",
        { display: "flex", flexDirection: "column", gap: "10px" },
        el(
          "div",
          { fontSize: "14px", fontWeight: 600, color: "#6ea925", textTransform: "uppercase", letterSpacing: "0.06em" },
          ogSafe(wave.displayLabel),
        ),
        el(
          "div",
          { fontSize: "30px", fontWeight: 700, letterSpacing: "-0.028em", lineHeight: 1.2 },
          ogSafe(c.headline),
        ),
      ),

      // Mini Launch Burst Bars
      el(
        "div",
        {
          display: "flex",
          alignItems: "flex-end",
          gap: "8px",
          height: "110px",
          padding: "8px 0 4px",
          borderBottom: "1px solid #e6ebe3",
        },
        ...counts.map((v, i) =>
          el("div", {
            flex: 1,
            height: `${Math.max(8, Math.round((v / maxBin) * 96))}px`,
            borderRadius: "5px 5px 2px 2px",
            background: i === peakIdx ? "#11382b" : v > maxBin * 0.45 ? "#8dc63f" : "#dce4d8",
          }),
        ),
      ),

      // 4 Stat Tiles
      el(
        "div",
        { display: "flex", gap: "14px" },
        el(
          "div",
          {
            flex: 1,
            display: "flex",
            flexDirection: "column",
            background: "#11382b",
            color: "#ffffff",
            borderRadius: "14px",
            padding: "14px 18px",
          },
          el("div", { fontSize: "13px", color: "rgba(255,255,255,0.72)", fontWeight: 600 }, "SAME-NAME WAVE"),
          el("div", { fontSize: "32px", fontWeight: 700, fontFamily: "JetBrains Mono" }, `${cur?.n ?? 0}${c.counts.is_floor ? "+" : ""}`),
        ),
        el(
          "div",
          { flex: 1, display: "flex", flexDirection: "column", background: "#f5f6f2", borderRadius: "14px", padding: "14px 18px" },
          el("div", { fontSize: "13px", color: "#7c8a82", fontWeight: 600 }, "PEAK HOUR"),
          el("div", { fontSize: "32px", fontWeight: 700, fontFamily: "JetBrains Mono" }, `${cur?.peak_hour ?? 0}/hr`),
        ),
        el(
          "div",
          { flex: 1, display: "flex", flexDirection: "column", background: "#f5f6f2", borderRadius: "14px", padding: "14px 18px" },
          el("div", { fontSize: "13px", color: "#7c8a82", fontWeight: 600 }, "TRENDING / LEADER"),
          el(
            "div",
            { fontSize: "26px", fontWeight: 700, fontFamily: "JetBrains Mono" },
            `${cur?.trending.rank ? `#${cur.trending.rank}` : "Old"} / ${cur?.leader ? `#${cur.leader.rank}` : "-"}`,
          ),
        ),
        el(
          "div",
          {
            flex: 1,
            display: "flex",
            flexDirection: "column",
            background: c.address?.exceeds_control || c.wash.flagged ? "#fef4e4" : "#eef7e1",
            borderRadius: "14px",
            padding: "14px 18px",
          },
          el(
            "div",
            { fontSize: "13px", color: c.address?.exceeds_control || c.wash.flagged ? "#8a4800" : "#2c5209", fontWeight: 600 },
            c.address?.exceeds_control ? "LOOK-ALIKE ADDR" : c.wash.flagged ? "LEADER HOLDERS" : "ENUMERATION",
          ),
          el(
            "div",
            {
              fontSize: "28px",
              fontWeight: 700,
              fontFamily: "JetBrains Mono",
              color: c.address?.exceeds_control || c.wash.flagged ? "#8a4800" : "#2c5209",
            },
            c.address?.exceeds_control
              ? `${c.address.similar_mints} match`
              : c.wash.flagged && c.wash.leader_holders != null
                ? `${c.wash.leader_holders} only`
                : `${c.enumeration.pages} pages`,
          ),
        ),
      ),
    ),

    // Footer Attribution
    el(
      "div",
      { display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "15px", color: "#5c6962" },
      el("div", { fontFamily: "JetBrains Mono" }, `${c.enumeration.pages} search pages · ${c.counts.is_floor ? "Floor count" : "Exact count"}`),
      el("div", { fontWeight: 600, color: "#11382b" }, "Data by CoinGecko API · GeckoTerminal"),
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
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      background: "#f5f6f2",
      padding: "44px 52px",
      fontFamily: "Inter",
      color: "#111814",
    },
    el(
      "div",
      { display: "flex", alignItems: "center", justifyContent: "space-between" },
      el(
        "div",
        { display: "flex", alignItems: "center", gap: "14px" },
        el(
          "div",
          {
            width: "44px",
            height: "44px",
            borderRadius: "12px",
            background: "#11382b",
            color: "#8dc63f",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "24px",
            fontWeight: 700,
          },
          "N",
        ),
        el("div", { fontSize: "30px", fontWeight: 700, letterSpacing: "-0.03em" }, "Namesake"),
      ),
      el(
        "div",
        { padding: "8px 16px", borderRadius: "999px", background: "#eef7e1", color: "#2c5209", fontSize: "16px", fontWeight: 600 },
        `Live Solana Census · ${pt.date}`,
      ),
    ),

    el(
      "div",
      { display: "flex", flexDirection: "column", gap: "12px" },
      el("div", { fontSize: "44px", fontWeight: 700, letterSpacing: "-0.035em", lineHeight: 1.12 }, "Every Solana token sharing a trending ticker's exact name."),
      top &&
        el(
          "div",
          { fontSize: "22px", color: "#4b5851" },
          `Largest wave today: ${ogSafe(top.label)} (${top.n}${top.is_floor ? "+" : ""} same-name tokens)`,
        ),
    ),

    el(
      "div",
      { display: "flex", gap: "18px" },
      el(
        "div",
        { flex: 1, display: "flex", flexDirection: "column", background: "#11382b", color: "#fff", borderRadius: "18px", padding: "22px 24px" },
        el("div", { fontSize: "14px", color: "rgba(255,255,255,0.72)", fontWeight: 600 }, "SWARM RATE"),
        el("div", { fontSize: "48px", fontWeight: 700, fontFamily: "JetBrains Mono" }, fmtPct(pt.swarm_rate)),
      ),
      el(
        "div",
        { flex: 1, display: "flex", flexDirection: "column", background: "#ffffff", border: "1px solid #dfe5dc", borderRadius: "18px", padding: "22px 24px" },
        el("div", { fontSize: "14px", color: "#7c8a82", fontWeight: 600 }, "MEDIAN WAVE"),
        el("div", { fontSize: "48px", fontWeight: 700, fontFamily: "JetBrains Mono" }, String(pt.median_wave_size ?? "—")),
      ),
      el(
        "div",
        { flex: 1, display: "flex", flexDirection: "column", background: "#ffffff", border: "1px solid #dfe5dc", borderRadius: "18px", padding: "22px 24px" },
        el("div", { fontSize: "14px", color: "#7c8a82", fontWeight: 600 }, "UNLISTED VOL"),
        el("div", { fontSize: "48px", fontWeight: 700, fontFamily: "JetBrains Mono" }, fmtPct(pt.unlisted_share, 1)),
      ),
      el(
        "div",
        { flex: 1, display: "flex", flexDirection: "column", background: "#fef4e4", border: "1px solid #f5d5a3", borderRadius: "18px", padding: "22px 24px" },
        el("div", { fontSize: "14px", color: "#8a4800", fontWeight: 600 }, "WASH LEADERS"),
        el("div", { fontSize: "48px", fontWeight: 700, fontFamily: "JetBrains Mono", color: "#8a4800" }, fmtPct(pt.wash_leader_rate)),
      ),
    ),

    el(
      "div",
      { display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "16px", color: "#5c6962" },
      el("div", {}, "Anchored daily on Solana via SPL Memo"),
      el("div", { fontWeight: 700, color: "#11382b" }, "Data by CoinGecko API · GeckoTerminal"),
    ),
  );

  const svg = await satori(tree, { width: 1200, height: 630, fonts: getFonts() });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng());
}
