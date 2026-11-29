import { Router } from "express";
import { cachedScrape } from "../scrape/scrapeProxy.js";
import { malApiGet } from "../official/client.js";
import { normalizeAnimeListItem, normalizeMangaListItem } from "../official/normalize.js";
import { ANIME_FIELDS_LIST, MANGA_FIELDS_LIST } from "../official/fields.js";
import { config } from "../config.js";

const router = Router();

// Jikan's `filter` query roughly maps to the official API's ranking_type.
// Valid ranking_type values: all, airing, upcoming, tv, ova, movie,
// special, bypopularity, favorite.
router.get(
  "/top/anime",
  cachedScrape(
    (req) => `GET /top/anime?page=${req.query.page || 1}&filter=${req.query.filter || "all"}`,
    config.cacheTtl.top,
    async (req) => {
      const rankingType = req.query.filter || "all";
      const limit = Math.min(Number(req.query.limit) || 25, 100);
      const offset = ((Number(req.query.page) || 1) - 1) * limit;
      const json = await malApiGet(
        `/anime/ranking?ranking_type=${rankingType}&limit=${limit}&offset=${offset}&fields=${ANIME_FIELDS_LIST}`
      );
      return (json.data || []).map(normalizeAnimeListItem);
    }
  )
);

router.get(
  "/top/manga",
  cachedScrape(
    (req) => `GET /top/manga?page=${req.query.page || 1}&filter=${req.query.filter || "all"}`,
    config.cacheTtl.top,
    async (req) => {
      const rankingType = req.query.filter || "all"; // manga: all, manga, novels, oneshots, doujin, manhwa, manhua, bypopularity, favorite
      const limit = Math.min(Number(req.query.limit) || 25, 100);
      const offset = ((Number(req.query.page) || 1) - 1) * limit;
      const json = await malApiGet(
        `/manga/ranking?ranking_type=${rankingType}&limit=${limit}&offset=${offset}&fields=${MANGA_FIELDS_LIST}`
      );
      return (json.data || []).map(normalizeMangaListItem);
    }
  )
);

export default router;
