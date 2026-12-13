import { loadEnv } from "./config.js";
loadEnv();
import { writeThread } from "./thread.js";

const day = process.argv[2] ?? new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const thread = writeThread(day);
console.log(thread.tweets.map((t, i) => `[${i + 1}/${thread.tweets.length}]\n${t}`).join("\n\n"));
