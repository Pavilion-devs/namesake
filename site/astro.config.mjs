import { defineConfig } from "astro/config";

export default defineConfig({
  output: "static",
  site: process.env.NAMESAKE_SITE_URL ?? "https://namesake-sol.vercel.app",
  build: {
    assets: "_assets",
  },
});
