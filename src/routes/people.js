import { Router } from "express";
import { cachedScrape, notImplemented, detailRedirectId } from "../scrape/scrapeProxy.js";
import { getOrProduceJson } from "../cacheHandler.js";
import { fetchMalHtml, fetchMalPage } from "../scrape/httpClient.js";
import { parsePersonFull } from "../scrape/parsers/person.js";
import { parsePeopleSearch } from "../scrape/parsers/search.js";
import { config } from "../config.js";

const router = Router();

async function scrapePersonById(id) {
  const html = await fetchMalHtml(`/people/${id}`);
  return parsePersonFull(html, id);
}

/** Cached the same way as the `/people/:id` route below, so a search that
 * redirects straight to a detail page (see below) shares cache rows with
 * direct lookups. */
async function getPersonFullCached(id) {
  return getOrProduceJson(`GET /people/${id}`, config.cacheTtl.default, () => scrapePersonById(id));
}

router.get(
  "/people/:id",
  cachedScrape((req) => `GET /people/${req.params.id}`, config.cacheTtl.default, (req) => scrapePersonById(req.params.id))
);
router.get(
  "/people/:id/full",
  cachedScrape((req) => `GET /people/${req.params.id}/full`, config.cacheTtl.default, (req) =>
    scrapePersonById(req.params.id)
  )
);

// Not in the official API — scraped from https://myanimelist.net/people.php?cat=person&q=
//
// When exactly one person matches, MAL itself redirects straight to that
// person's detail page instead of rendering a results list (confirmed live
// behavior) — the redirect branch signals which id via a one-item stub;
// the enrichment step below fetches its full record uniformly along with
// every other result, so there's no separate code path for it.
//
// Every result gets enriched with its full detail record (given_name,
// family_name, birthday, about, voices, anime, manga, etc.) via
// getPersonFullCached, which shares its cache with `/people/:id` — so
// overlapping lookups reuse whatever's already cached instead of
// re-fetching.
//
// This is genuinely slow the first time: up to `limit` extra fetches per
// search. Keep `limit` modest — default 10, capped at 25 — rather than
// Jikan's usual 25, since Jikan does this enrichment as a background job
// and we're doing it inline on the request.
router.get(
  "/people",
  cachedScrape(
    (req) => `GET /people?q=${req.query.q || ""}&page=${req.query.page || 1}&limit=${req.query.limit || 10}`,
    config.cacheTtl.default,
    async (req) => {
      const q = req.query.q || "";
      const page = Number(req.query.page) || 1;
      const limit = Math.min(Number(req.query.limit) || 10, 25);

      const { html, url } = await fetchMalPage(
        `/people.php?cat=person&q=${encodeURIComponent(q)}&show=${(page - 1) * 50}`
      );

      const redirectedId = detailRedirectId(url, "people");
      const rawResults = redirectedId
        ? [{ mal_id: redirectedId }]
        : parsePeopleSearch(html).slice(0, limit);

      const enriched = [];
      for (const item of rawResults.slice(0, limit)) {
        try {
          enriched.push(await getPersonFullCached(item.mal_id));
        } catch (err) {
          enriched.push({ ...item, _enrich_error: err?.message || String(err) });
        }
      }
      return enriched;
    }
  )
);

for (const sub of ["anime", "voices", "manga", "pictures"]) {
  router.get(`/people/:id/${sub}`, notImplemented(`/people/:id/${sub}`));
}

export default router;
