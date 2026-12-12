import { join } from "node:path";
import { CFG, DATA, loadEnv } from "./config.js";
loadEnv();
import { CoinGecko } from "./client.js";
import { loadIndex, risingSwarms, runSweep } from "./sweep.js";
import { isoNow, writeJson } from "./util.js";

const cg = new CoinGecko({ budget: CFG.budget.sweep });
const res = await runSweep(cg);
const rising = risingSwarms(loadIndex());
writeJson(join(DATA, "rising.json"), { at: isoNow(), window_hours: CFG.sweep.risingWindowHours, min_group: CFG.sweep.risingMinGroup, rising: rising.slice(0, 50) });
console.log(JSON.stringify({ ...res, rising_top: rising.slice(0, 5).map((r) => `${r.name}/${r.symbol} ×${r.count}`) }));
