// @ts-check
import { defineConfig } from "astro/config"

export default defineConfig({
  // ponytail: placeholder until the customer picks a domain; only used for og:image URLs.
  site: "https://pbike-booking.workers.dev",
  build: { format: "directory" }
})
