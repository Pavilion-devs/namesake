import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DATA } from "./config.js";
import type { NameCensus } from "./census.js";
import type { RisingSwarm } from "./sweep.js";
import { readJson, writeJson } from "./util.js";

export const SCHEMA = 1;

export interface Snapshot {
  schema: number;
  run: { at: string; finished_at: string; credits: number; names_total: number; names_done: number; skipped: string[]; invalid_pools_skipped: number };
  attribution: string;
  rising: (RisingSwarm & { trending: boolean })[];
  names: NameCensus[];
}

export const ATTRIBUTION = "Data by CoinGecko API · On-chain data provided by GeckoTerminal";

/** Derived data only: no raw API responses are ever written to data/. */
export function writeSnapshot(s: Snapshot, outFile?: string): string {
  if (outFile) {
    writeJson(outFile, s, false);
    return outFile;
  }
  const file = join(DATA, "census", s.run.at.slice(0, 10), `${s.run.at.slice(11, 13)}${s.run.at.slice(14, 16)}.json`);
  writeJson(file, s, false);
  writeJson(join(DATA, "latest.json"), s, false);
  return file;
}

export function snapshotsForDay(day: string): { file: string; snap: Snapshot }[] {
  const dir = join(DATA, "census", day);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => ({ file: join(dir, f), snap: readJson<Snapshot>(join(dir, f), null as unknown as Snapshot) }));
}
