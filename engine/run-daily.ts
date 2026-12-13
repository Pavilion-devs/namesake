import { loadEnv } from "./config.js";
loadEnv();
import { writeDaily } from "./aggregate.js";
import { anchorDay } from "./anchor.js";
import { writeThread } from "./thread.js";

const args = process.argv.slice(2);
const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const day = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? yesterday;
const point = writeDaily(day);
console.log(JSON.stringify(point));
if (!args.includes("--no-anchor")) {
  try {
    await anchorDay(day);
  } catch (e) {
    // The aggregate is still written and committed; the anchor can be re-run later with `npm run anchor -- <date>`.
    console.warn(`ANCHOR SKIPPED for ${day}: ${(e as Error).message}`);
  }
}
try {
  const thread = writeThread(day);
  console.log(`thread: ${thread.tweets.length} tweets written to data/media/${day}/`);
} catch (e) {
  console.warn(`THREAD SKIPPED for ${day}: ${(e as Error).message}`);
}
