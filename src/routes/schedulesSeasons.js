import { Router } from "express";
import { cachedScrape, notImplemented } from "../scrape/scrapeProxy.js";
import { malApiGet } from "../official/client.js";
import { normalizeAnimeListItem } from "../official/normalize.js";
import { ANIME_FIELDS_LIST } from "../official/fields.js";
import { config } from "../config.js";

const router = Router();

function currentYearSeason() {
  const now = new Date();
  const month = now.getUTCMonth() + 1;
  const season = month <= 3 ? "winter" : month <= 6 ? "spring" : month <= 9 ? "summer" : "fall";
  return { year: now.getUTCFullYear(), season };
}

async function fetchSeason(year, season, req) {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const offset = ((Number(req.query.page) || 1) - 1) * limit;
  const json = await malApiGet(
    `/anime/season/${year}/${season}?limit=${limit}&offset=${offset}&fields=${ANIME_FIELDS_LIST}`
  );
  return (json.data || []).map(normalizeAnimeListItem);
}

router.get(
  "/seasons/now",
  cachedScrape(() => `GET /seasons/now`, config.cacheTtl.seasonsNow, async (req) => {
    const { year, season } = currentYearSeason();
    return fetchSeason(year, season, req);
  })
);

router.get(
  "/seasons/:year/:season",
  cachedScrape(
    (req) => `GET /seasons/${req.params.year}/${req.params.season}`,
    config.cacheTtl.default,
    async (req) => fetchSeason(req.params.year, req.params.season, req)
  )
);

router.get("/seasons", notImplemented("/seasons (archive list of available season/year pairs)"));
router.get("/seasons/upcoming", notImplemented("/seasons/upcoming"));
router.get("/schedules", notImplemented("/schedules"));
router.get("/schedules/:filter", notImplemented("/schedules/:filter"));

export default router;
