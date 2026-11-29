import { Router } from "express";
import { cachedScrape, notImplemented, detailRedirectId } from "../scrape/scrapeProxy.js";
import { getOrProduceJson } from "../cacheHandler.js";
import { fetchMalHtml, fetchMalPage } from "../scrape/httpClient.js";
import { parseCharacterFull } from "../scrape/parsers/character.js";
import { parseCharacterSearch } from "../scrape/parsers/search.js";
import { config } from "../config.js";

const router = Router();

/** Scrapes + parses a single character page (no caching here — caller decides). */
async function scrapeCharacterById(id) {
  const html = await fetchMalHtml(`/character/${id}`);
  return parseCharacterFull(html, id);
}

/**
 * Cache-or-scrape a character's full detail, keyed exactly the same way
 * the `/characters/:id` route below caches it — so a search that enriches
 * its results (see `/characters?q=`) shares cache rows with direct
 * `/characters/:id` lookups, in both directions: a search populates the
 * cache for anyone who later looks up one of its results directly, and a
 * previously-viewed character's cache entry gets reused instead of
 * re-scraped when it later shows up in a search.
 */
async function getCharacterFullCached(id) {
  return getOrProduceJson(`GET /characters/${id}`, config.cacheTtl.default, () => scrapeCharacterById(id));
}

router.get(
  "/characters/:id",
  cachedScrape((req) => `GET /characters/${req.params.id}`, config.cacheTtl.default, (req) =>
    scrapeCharacterById(req.params.id)
  )
);
router.get(
  "/characters/:id/full",
  cachedScrape((req) => `GET /characters/${req.params.id}/full`, config.cacheTtl.default, (req) =>
    scrapeCharacterById(req.params.id)
  )
);

// Not in the official API — scraped from https://myanimelist.net/character.php?cat=character&q=
//
// Jikan's own character search returns full CharacterResource objects (see
// its toArray(): mal_id, url, images, name, name_kanji, nicknames,
// favorites, about, anime, manga, voices) — not a lightweight preview. To
// match that, each result from the search-results page gets enriched with
// its full detail page (via getCharacterFullCached, so repeated/overlapping
// searches reuse whatever's already cached instead of re-scraping).
//
// When exactly one character matches, MAL itself redirects straight to
// that character's detail page instead of rendering a results list
// (confirmed live behavior for people/anime/manga search — the same thing
// happens here) — so the response is just that one full record, matching
// real MAL/Jikan behavior, and skips the enrichment loop entirely since
// there's nothing left to enrich.
//
// This is genuinely slow the first time: up to `limit` extra MAL page
// fetches per search, each throttled by SCRAPE_MIN_DELAY_MS (2s default).
// Keep `limit` modest — default 10, capped at 25 — rather than Jikan's
// usual 25, since Jikan does this enrichment as a background job and we're
// doing it inline on the request.
router.get(
  "/characters",
  cachedScrape(
    (req) => `GET /characters?q=${req.query.q || ""}&page=${req.query.page || 1}&limit=${req.query.limit || 10}`,
    config.cacheTtl.default,
    async (req) => {
      const q = req.query.q || "";
      const page = Number(req.query.page) || 1;
      const limit = Math.min(Number(req.query.limit) || 10, 25);

      const { html, url } = await fetchMalPage(
        `/character.php?cat=character&q=${encodeURIComponent(q)}&show=${(page - 1) * 50}`
      );

      const redirectedId = detailRedirectId(url, "character");
      if (redirectedId) return [await getCharacterFullCached(redirectedId)];

      const listResults = parseCharacterSearch(html).slice(0, limit);

      const enriched = [];
      for (const item of listResults) {
        try {
          const full = await getCharacterFullCached(item.mal_id);
          enriched.push({
            mal_id: item.mal_id,
            url: item.url,
            images: full.images || item.images,
            name: full.name || item.name,
            name_kanji: full.name_kanji,
            nicknames: full.nicknames,
            favorites: full.favorites ?? item.favorites ?? null,
            about: full.about,
            anime: full.anime,
            manga: full.manga,
            voices: full.voices,
          });
        } catch (err) {
          // Don't let one bad character page fail the whole search —
          // fall back to what the search-results row itself gave us.
          enriched.push({
            mal_id: item.mal_id,
            url: item.url,
            images: item.images,
            name: item.name,
            name_kanji: null,
            nicknames: [],
            favorites: item.favorites ?? null,
            about: null,
            anime: item.anime || [],
            manga: item.manga || [],
            voices: [],
            _enrich_error: err?.message || String(err),
          });
        }
      }
      return enriched;
    }
  )
);

for (const sub of ["anime", "manga", "voices", "pictures"]) {
  router.get(`/characters/:id/${sub}`, notImplemented(`/characters/:id/${sub}`));
}

export default router;
