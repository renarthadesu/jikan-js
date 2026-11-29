import express from "express";
import v4Routes from "./routes/index.js";
import { cacheCount } from "./db.js";
import { config } from "./config.js";

export const app = express();

app.disable("x-powered-by");

app.get("/", (req, res) => {
  res.json({
    name: "jikan-rest-js",
    description:
      "Unofficial JS/Express reimplementation of jikan-rest. Sources data from " +
      "the official MyAnimeList API v2 (when MAL_CLIENT_ID is set) and falls " +
      "back to scraping myanimelist.net, normalizing both into a Jikan-like " +
      "schema. Caches results in SQLite.",
    source_mode: config.malClientId ? "official_api + scrape fallback" : "scrape only (MAL_CLIENT_ID not set)",
    official_api_base_url: config.officialApiBaseUrl,
    mal_base_url: config.malBaseUrl,
    cached_entries: cacheCount(),
    usage: "See /v4/... — same paths as https://docs.api.jikan.moe/ (not all endpoints implemented, see README)",
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", cached_entries: cacheCount() });
});

app.use("/v4", v4Routes);

// 404 for anything else, shaped like Jikan's own not-found error payload.
app.use((req, res) => {
  res.status(404).json({
    status: 404,
    type: "NotFoundException",
    message: `Route ${req.method} ${req.originalUrl} not found. Did you mean /v4${req.path}?`,
  });
});

// Final error handler.
app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).json({
    status: 500,
    type: "InternalException",
    message: err?.message || "Internal server error",
  });
});
