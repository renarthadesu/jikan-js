import { app } from "./app.js";
import { config } from "./config.js";
import { purgeExpired } from "./db.js";

// Sweep expired cache rows every 30 minutes so the SQLite file doesn't grow
// unbounded with stale entries.
setInterval(() => {
  const removed = purgeExpired();
  if (removed > 0) console.log(`[cache] purged ${removed} expired entries`);
}, 30 * 60 * 1000);

app.listen(config.port, () => {
  console.log(`jikan-rest-js listening on http://localhost:${config.port}`);
  console.log(
    config.malClientId
      ? `Source: official MAL API v2 (${config.officialApiBaseUrl}), falling back to scraping ${config.malBaseUrl}`
      : `MAL_CLIENT_ID not set — using scraping only (${config.malBaseUrl}). Set MAL_CLIENT_ID in .env for the official API.`
  );
  console.log(`Try: http://localhost:${config.port}/v4/anime/1/full`);
});
