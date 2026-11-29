import { cachedHandler } from "../cacheHandler.js";
import { config } from "../config.js";

/**
 * Builds a route handler that:
 *  1. checks the SQLite cache
 *  2. on miss, calls `produce(req)` -> plain JS object (the parsed data)
 *  3. JSON-stringifies + caches + returns it
 *
 * `produce` should throw a `ScrapeHttpError` (see httpClient.js) for
 * upstream-page problems (404, blocked, etc.) — those get mapped to a
 * sensible HTTP status automatically.
 */
export function cachedScrape(cacheKeyFn, ttlSeconds, produce) {
  return cachedHandler(cacheKeyFn, ttlSeconds ?? config.cacheTtl.default, async (req) => {
    const data = await produce(req);
    return {
      statusCode: 200,
      body: JSON.stringify({ data }),
      contentType: "application/json",
    };
  });
}

/** Placeholder for routes whose scraper hasn't been written yet. */
export function notImplemented(routeLabel) {
  return (req, res) => {
    res.status(501).json({
      status: 501,
      type: "NotImplemented",
      message:
        `Scraper for "${routeLabel}" isn't implemented yet (source mode: ${config.sourceMode}). ` +
        "Jikan's public API is down, so there's no proxy fallback either. " +
        "See src/scrape/parsers/ to add a parser for this endpoint.",
    });
  };
}

/**
 * Tries each producer in order, falling through to the next on failure
 * (e.g. official API has no Client ID configured, or MAL blocked a
 * scrape request). Throws the last error if every option fails.
 */
export async function firstSuccess(fns) {
  let lastErr;
  for (const fn of fns) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

/**
 * When a MAL search matches exactly one result, MAL itself 302-redirects
 * straight to that item's detail page instead of rendering a results list
 * (confirmed live behavior — e.g. `people.php?q=<exact name>` lands on
 * `/people/{id}/{slug}`). Given the final URL a search fetch landed on
 * (see `fetchMalPage` in httpClient.js) and the category's detail-page
 * path segment ("anime" | "manga" | "character" | "people"), returns the
 * redirected-to mal_id, or null if the URL is still the search page (i.e.
 * there were zero or multiple results).
 */
export function detailRedirectId(finalUrl, category) {
  if (!finalUrl) return null;
  const m = finalUrl.match(new RegExp(`/${category}/(\\d+)(?:/|$|\\?)`));
  return m ? Number(m[1]) : null;
}
