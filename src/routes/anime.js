import { Router } from "express";
import { cachedScrape, notImplemented, firstSuccess, detailRedirectId } from "../scrape/scrapeProxy.js";
import { getOrProduceJson } from "../cacheHandler.js";
import { malApiGet } from "../official/client.js";
import { normalizeAnimeNode, normalizeAnimeListItem } from "../official/normalize.js";
import { ANIME_FIELDS_FULL, ANIME_FIELDS_LIST } from "../official/fields.js";
import { fetchMalHtml, fetchMalPage } from "../scrape/httpClient.js";
import { parseAnimeFull } from "../scrape/parsers/anime.js";
import { parseAnimeSearch } from "../scrape/parsers/search.js";
import { config } from "../config.js";

const router = Router();

async function viaOfficialById(id) {
  return normalizeAnimeNode(await malApiGet(`/anime/${id}?fields=${ANIME_FIELDS_FULL}`));
}
async function viaScrapeById(id) {
  const html = await fetchMalHtml(`/anime/${id}`);
  return parseAnimeFull(html, id);
}

/** Cached the same way as `/anime/:id` below, so a search that redirects
 * straight to a detail page (see below) shares cache rows with direct
 * lookups. */
async function getAnimeFullCached(id) {
  return getOrProduceJson(`GET /anime/${id}`, config.cacheTtl.default, () =>
    firstSuccess([() => viaOfficialById(id), () => viaScrapeById(id)])
  );
}

router.get(
  "/anime/:id",
  cachedScrape((req) => `GET /anime/${req.params.id}`, config.cacheTtl.default, (req) =>
    firstSuccess([() => viaOfficialById(req.params.id), () => viaScrapeById(req.params.id)])
  )
);
router.get(
  "/anime/:id/full",
  cachedScrape((req) => `GET /anime/${req.params.id}/full`, config.cacheTtl.default, (req) =>
    firstSuccess([() => viaOfficialById(req.params.id), () => viaScrapeById(req.params.id)])
  )
);

// When exactly one anime matches, MAL itself redirects straight to that
// anime's detail page instead of rendering a results list (confirmed live
// behavior) — the redirect branch just signals which id via a one-item stub;
// the enrichment step below fetches its full record uniformly along with
// every other result, so there's no separate code path for it.
//
// Every result — whether from the official API's lightweight list or the
// scrape fallback's bare table/card row — gets enriched with its full
// detail record (genres, synopsis, score, relations, studios, etc.) via
// getAnimeFullCached, so search results carry the same depth as a direct
// `/anime/:id` lookup. That function shares its cache with the `/anime/:id`
// route (same key), so overlapping lookups reuse whatever's already cached
// instead of re-fetching — including a redirected single result, which was
// just cached a moment ago by the branch above.
//
// This is genuinely slow the first time: up to `limit` extra fetches per
// search. Keep `limit` modest — default 10, capped at 25 — rather than
// Jikan's usual 25, since Jikan does this enrichment as a background job
// and we're doing it inline on the request.
router.get(
  "/anime",
  cachedScrape(
    (req) => `GET /anime?q=${req.query.q || ""}&page=${req.query.page || 1}&limit=${req.query.limit || 10}`,
    config.cacheTtl.default,
    async (req) => {
      const limit = Math.min(Number(req.query.limit) || 10, 25);

      const rawResults = await firstSuccess([
        async () => {
          const q = req.query.q || "";
          const offset = ((Number(req.query.page) || 1) - 1) * limit;
          const json = await malApiGet(
            `/anime?q=${encodeURIComponent(q)}&limit=${limit}&offset=${offset}&fields=${ANIME_FIELDS_LIST}`
          );
          return (json.data || []).map(normalizeAnimeListItem);
        },
        async () => {
          const q = req.query.q || "";
          const page = req.query.page || "1";
          const { html, url } = await fetchMalPage(
            `/anime.php?cat=anime&q=${encodeURIComponent(q)}&show=${(Number(page) - 1) * 50}`
          );

          const redirectedId = detailRedirectId(url, "anime");
          if (redirectedId) return [{ mal_id: redirectedId }];

          return parseAnimeSearch(html).slice(0, limit);
        },
      ]);

      const enriched = [];
      for (const item of rawResults.slice(0, limit)) {
        try {
          enriched.push(await getAnimeFullCached(item.mal_id));
        } catch (err) {
          // Don't let one bad anime page fail the whole search — fall
          // back to whatever the list/card row itself gave us.
          enriched.push({ ...item, _enrich_error: err?.message || String(err) });
        }
      }
      return enriched;
    }
  )
);

for (const sub of [
  "characters", "staff", "episodes", "news", "forum", "videos",
  "videos/episodes", "pictures", "statistics", "moreinfo",
  "recommendations", "userupdates", "reviews", "relations", "themes",
  "external", "streaming",
]) {
  router.get(`/anime/:id/${sub}`, notImplemented(`/anime/:id/${sub}`));
}
router.get("/anime/:id/episodes/:episode", notImplemented("/anime/:id/episodes/:episode"));

export default router;
