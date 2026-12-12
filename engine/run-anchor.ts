import { loadEnv } from "./config.js";
loadEnv();
import { anchorDay } from "./anchor.js";

const day = process.argv[2] ?? new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
await anchorDay(day);
