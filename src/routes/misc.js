import { Router } from "express";
import { notImplemented } from "../scrape/scrapeProxy.js";
import {
  ANIME_GENRES, ANIME_EXPLICIT_GENRES, ANIME_THEMES, ANIME_DEMOGRAPHICS,
  MANGA_GENRES, MANGA_EXPLICIT_GENRES, MANGA_THEMES, MANGA_DEMOGRAPHICS,
} from "../scrape/genres.js";

const router = Router();

// Genres are a static, well-known taxonomy — served straight from memory,
// no scraping/caching needed.
router.get("/genres/anime", (req, res) => {
  const filter = req.query.filter;
  let data = ANIME_GENRES;
  if (filter === "genres") data = ANIME_GENRES;
  else if (filter === "explicit_genres") data = ANIME_EXPLICIT_GENRES;
  else if (filter === "themes") data = ANIME_THEMES;
  else if (filter === "demographics") data = ANIME_DEMOGRAPHICS;
  res.json({ data });
});

router.get("/genres/manga", (req, res) => {
  const filter = req.query.filter;
  let data = MANGA_GENRES;
  if (filter === "genres") data = MANGA_GENRES;
  else if (filter === "explicit_genres") data = MANGA_EXPLICIT_GENRES;
  else if (filter === "themes") data = MANGA_THEMES;
  else if (filter === "demographics") data = MANGA_DEMOGRAPHICS;
  res.json({ data });
});

router.get("/magazines", notImplemented("/magazines"));
router.get("/producers", notImplemented("/producers"));
router.get("/producers/:id", notImplemented("/producers/:id"));
router.get("/producers/:id/full", notImplemented("/producers/:id/full"));

export default router;
