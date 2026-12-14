import type { APIRoute } from "astro";
import { getSiteData, type WaveRecord } from "../../lib/data";
import { renderWaveOgPng } from "../../lib/og";

export function getStaticPaths() {
  const data = getSiteData();
  return data.allWaves
    .filter((w) => w.displaySafe)
    .map((w) => ({
      params: { slug: w.slug },
      props: { wave: w },
    }));
}

export const GET: APIRoute = async ({ props }) => {
  const png = await renderWaveOgPng((props as { wave: WaveRecord }).wave);
  return new Response(new Uint8Array(png), {
    headers: { "content-type": "image/png", "cache-control": "public, max-age=3600" },
  });
};
