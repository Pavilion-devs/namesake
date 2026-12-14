import type { APIRoute } from "astro";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DATA_DIR, getSiteData } from "../../lib/data";

export function getStaticPaths() {
  const data = getSiteData();
  const rels = new Set<string>();
  for (const a of data.anchors) {
    for (const rel of Object.keys(a.bundle.files)) rels.add(rel);
  }
  return [...rels].map((file) => ({ params: { file } }));
}

export const GET: APIRoute = ({ params }) => {
  const rel = params.file ?? "";
  if (!rel.startsWith("data/") || rel.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const abs = resolve(join(DATA_DIR, "..", rel));
  if (!existsSync(abs)) return new Response("Not found", { status: 404 });
  return new Response(readFileSync(abs), {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
};
