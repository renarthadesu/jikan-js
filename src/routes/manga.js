import { Router } from "express";
import { cachedScrape, notImplemented, firstSuccess, detailRedirectId } from "../scrape/scrapeProxy.js";
import { getOrProduceJson } from "../cacheHandler.js";
import { malApiGet } from "../official/client.js";
import { normalizeMangaNode, normalizeMangaListItem } from "../official/normalize.js";
import { MANGA_FIELDS_FULL, MANGA_FIELDS_LIST } from "../official/fields.js";
import { fetchMalHtml, fetchMalPage } from "../scrape/httpClient.js";
import { parseMangaFull } from "../scrape/parsers/manga.js";
import { parseMangaSearch } from "../scrape/parsers/search.js";
import { config } from "../config.js";

const router = Router();

async function viaOfficialById(id) {
  return normalizeMangaNode(await malApiGet(`/manga/${id}?fields=${MANGA_FIELDS_FULL}`));
}
async function viaScrapeById(id) {
  const html = await fetchMalHtml(`/manga/${id}`);
  return parseMangaFull(html, id);
}

/** Cached the same way as `/manga/:id` below, so a search that redirects
 * straight to a detail page (see below) shares cache rows with direct
 * lookups. */
async function getMangaFullCached(id) {
  return getOrProduceJson(`GET /manga/${id}`, config.cacheTtl.default, () =>
    firstSuccess([() => viaOfficialById(id), () => viaScrapeById(id)])
  );
}

router.get(
  "/manga/:id",
  cachedScrape((req) => `GET /manga/${req.params.id}`, config.cacheTtl.default, (req) =>
    firstSuccess([() => viaOfficialById(req.params.id), () => viaScrapeById(req.params.id)])
  )
);
router.get(
  "/manga/:id/full",
  cachedScrape((req) => `GET /manga/${req.params.id}/full`, config.cacheTtl.default, (req) =>
    firstSuccess([() => viaOfficialById(req.params.id), () => viaScrapeById(req.params.id)])
  )
);

// Same enrichment + single-result-redirect story as anime search — see the
// comments there. Every result gets its full detail record (genres,
// authors, synopsis, relations, etc.) via getMangaFullCached, sharing cache
// with the `/manga/:id` route.
router.get(
  "/manga",
  cachedScrape(
    (req) => `GET /manga?q=${req.query.q || ""}&page=${req.query.page || 1}&limit=${req.query.limit || 10}`,
    config.cacheTtl.default,
    async (req) => {
      const limit = Math.min(Number(req.query.limit) || 10, 25);

      const rawResults = await firstSuccess([
        async () => {
          const q = req.query.q || "";
          const offset = ((Number(req.query.page) || 1) - 1) * limit;
          const json = await malApiGet(
            `/manga?q=${encodeURIComponent(q)}&limit=${limit}&offset=${offset}&fields=${MANGA_FIELDS_LIST}`
          );
          return (json.data || []).map(normalizeMangaListItem);
        },
        async () => {
          const q = req.query.q || "";
          const page = req.query.page || "1";
          const { html, url } = await fetchMalPage(
            `/manga.php?cat=manga&q=${encodeURIComponent(q)}&show=${(Number(page) - 1) * 50}`
          );

          const redirectedId = detailRedirectId(url, "manga");
          if (redirectedId) return [{ mal_id: redirectedId }];

          return parseMangaSearch(html).slice(0, limit);
        },
      ]);

      const enriched = [];
      for (const item of rawResults.slice(0, limit)) {
        try {
          enriched.push(await getMangaFullCached(item.mal_id));
        } catch (err) {
          enriched.push({ ...item, _enrich_error: err?.message || String(err) });
        }
      }
      return enriched;
    }
  )
);

for (const sub of [
  "characters", "news", "forum", "pictures", "statistics", "moreinfo",
  "recommendations", "userupdates", "reviews", "relations", "external",
]) {
  router.get(`/manga/:id/${sub}`, notImplemented(`/manga/:id/${sub}`));
}

export default router;
