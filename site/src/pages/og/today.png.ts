import type { APIRoute } from "astro";
import { getSiteData } from "../../lib/data";
import { renderTodayOgPng } from "../../lib/og";

export const GET: APIRoute = async () => {
  const data = getSiteData();
  const png = await renderTodayOgPng(data.livePoint);
  return new Response(new Uint8Array(png), {
    headers: { "content-type": "image/png", "cache-control": "public, max-age=3600" },
  });
};
