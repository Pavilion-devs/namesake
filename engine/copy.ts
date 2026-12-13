import type { AddressResult } from "./address.js";
import type { WaveAnalysis } from "./waves.js";

/**
 * Every sentence the engine writes comes from here, so the language policy can lint it.
 * Neutral words only: "same-name token", "listed / unlisted on CoinGecko", "look-alike address", "launched #N".
 */

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthYear = (iso: string) => `${MONTH[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
const dayMonth = (iso: string) => `${+iso.slice(8, 10)} ${MONTH[+iso.slice(5, 7) - 1]}`;
export const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
const fmtUsd = (x: number) => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${Math.round(x / 1e3)}K` : `$${Math.round(x)}`);

export interface CopyInput {
  label: string; // display name, e.g. MOONCAT or Heartbeat ($BEAT)
  floor: boolean;
  allTime: number;
  a: WaveAnalysis;
  address: AddressResult | null;
  leaderHolders: number | null;
}

/** Earlier waves big enough to call a swarm (scattered one-off launches don't count). */
export const MIN_SWARM = 5;
export const earlierSwarms = (a: WaveAnalysis) => (a.current ? a.waves.slice(0, -1) : a.waves).filter((w) => w.count >= MIN_SWARM);

export function headline({ label, floor, a }: CopyInput): string {
  const c = a.current;
  const ge = floor ? "≥" : "";
  if (!c) return `No new tokens named ${label} launched on Solana in the last 7 days.`;
  if (c.n === 1) return `${label}: no other token with this exact name launched in the current wave.`;
  const lead = `${ge}${c.n} tokens named ${label} launched on Solana since ${dayMonth(c.start)}`;
  const l = a.listing;
  const tail =
    l.state === "listed-in-wave" ? `CoinGecko lists one of them${a.mints.find((m) => m.mint === l.mint)?.rank ? `: the ${ordinal(a.mints.find((m) => m.mint === l.mint)!.rank!)} to launch` : ""}.`
    : l.state === "listed-older-active" ? `CoinGecko lists an older ${label} from ${monthYear(l.launched_at!)}.`
    : l.state === "listed-older-inactive" ? `The only ${label} listed on CoinGecko is an older token from ${monthYear(l.launched_at!)} with little trading.`
    : "CoinGecko lists none of them.";
  return `${lead}. ${tail}`;
}

export function facts({ label, a, address, leaderHolders, allTime }: CopyInput): string[] {
  const c = a.current;
  const out: string[] = [];
  if (!c) return out;
  if (c.peak_hour > 1) out.push(`${c.peak_hour} of them launched within a single hour.`);
  if (c.trending.rank) out.push(`The one on the trending list launched ${ordinal(c.trending.rank)}.`);
  else if (c.trending.launched_at) out.push(`The one on the trending list is older: it launched ${dayMonth(c.trending.launched_at)} ${c.trending.launched_at.slice(0, 4)}.`);
  if (c.leader && c.leader.rank !== c.trending.rank) {
    const h = leaderHolders != null ? `, and has ${leaderHolders.toLocaleString("en-US")} holders` : "";
    out.push(`The one with the most reported trading (${Math.round(c.leader.share * 100)}%, ${fmtUsd(c.leader.vol24)}) launched ${ordinal(c.leader.rank)}${h}.`);
  }
  const top = address?.exceeds_control ? address.groups.find((g) => g.kind === "prefix+suffix") ?? address.groups[0] : undefined;
  if (top) {
    const pat = `${top.prefix ?? "…"}…${top.suffix ?? ""}`.replace(/…$/, "…");
    const ctrl = address!.control;
    const ctrlNote = ctrl.draws > 1
      ? `avg ${ctrl.similar_mints} across ${ctrl.draws} random samples of unrelated tokens${ctrl.p_value != null ? `, p=${ctrl.p_value}` : ""}`
      : `${ctrl.similar_mints} in a same-size sample of unrelated tokens`;
    out.push(`${top.mints.length} share a look-alike address (${pat}); ${address!.similar_mints} in all have look-alike addresses (${ctrlNote}).`);
  }
  const earlier = earlierSwarms(a);
  if (earlier.length) {
    const big = [...earlier].sort((x, y) => y.count - x.count)[0];
    const more = earlier.length > 1 ? ` and ${earlier.length - 1} more` : "";
    out.push(`${label} has swarmed before: ${big.count} same-name tokens in ${monthYear(big.start)}${more}; ${allTime} in all.`);
  }
  return out;
}

export const METHOD_NOTE = (floor: boolean, pages: number, overlap: number | null) =>
  `${floor ? "Counts are floors. " : ""}Search pages read: ${pages}${overlap != null ? ` · agreement with the hourly sweep: ${Math.round(overlap * 100)}%` : ""}. Volume is as reported and may include wash trading.`;
