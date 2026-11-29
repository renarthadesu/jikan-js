import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function int(name, fallback) {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  port: int("PORT", 8080),
  upstreamBaseUrl: (process.env.UPSTREAM_BASE_URL || "https://api.jikan.moe/v4").replace(/\/+$/, ""),
  dbPath: path.isAbsolute(process.env.DB_PATH || "")
    ? process.env.DB_PATH
    : path.join(rootDir, process.env.DB_PATH || "./data/cache.sqlite3"),
  cacheTtl: {
    default: int("CACHE_TTL_DEFAULT", 86400),
    seasonsNow: int("CACHE_TTL_SEASONS_NOW", 3600),
    schedules: int("CACHE_TTL_SCHEDULES", 3600),
    top: int("CACHE_TTL_TOP", 21600),
    random: int("CACHE_TTL_RANDOM", 0),
    watch: int("CACHE_TTL_WATCH", 3600),
    users: int("CACHE_TTL_USERS", 3600),
    reviews: int("CACHE_TTL_REVIEWS", 21600),
  },
  upstreamMaxRps: int("UPSTREAM_MAX_RPS", 2),

  // "scrape" (default, direct from MAL) or "proxy" (old behaviour, needs a
  // working UPSTREAM_BASE_URL such as a Jikan instance that's back online).
  sourceMode: process.env.SOURCE_MODE || "scrape",
  malBaseUrl: (process.env.MAL_BASE_URL || "https://myanimelist.net").replace(/\/+$/, ""),
  // Minimum gap between outbound requests to MAL, in ms. MAL blocks/soft-bans
  // aggressive scrapers — keep this conservative (1 request per ~2s by default).
  scrapeMinDelayMs: int("SCRAPE_MIN_DELAY_MS", 2000),
  scrapeMaxRetries: int("SCRAPE_MAX_RETRIES", 3),

  // Official MyAnimeList API v2 — used for anime/manga search, detail,
  // ranking, and season (the parts it actually covers). Register at
  // https://myanimelist.net/apiconfig to get a Client ID.
  malClientId: process.env.MAL_CLIENT_ID || "",
  officialApiBaseUrl: (process.env.OFFICIAL_API_BASE_URL || "https://api.myanimelist.net/v2").replace(/\/+$/, ""),
  officialMinDelayMs: int("OFFICIAL_MIN_DELAY_MS", 350),
};
