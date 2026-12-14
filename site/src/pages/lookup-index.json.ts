import type { APIRoute } from "astro";
import { getSiteData } from "../lib/data";

export const GET: APIRoute = () => {
  const { lookupEntries } = getSiteData();
  return new Response(JSON.stringify(lookupEntries), {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
};
