import { getCached, setCached } from "./db.js";
import { config } from "./config.js";

/**
 * Generic cache-or-fetch handler. `fetchFn(req)` does the actual work
 * (scrape MAL, or proxy to an upstream API) and must return
 * { statusCode, body, contentType }. Caching logic is identical either way.
 */
export function cachedHandler(cacheKeyFn, ttlSeconds, fetchFn) {
  const ttl = ttlSeconds ?? config.cacheTtl.default;
  return async (req, res) => {
    const cacheKey = cacheKeyFn(req);

    if (ttl > 0) {
      const cached = getCached(cacheKey);
      if (cached && !cached.isExpired) {
        res.set("X-Cache", "HIT");
        res.set("X-Cache-Expires-At", String(cached.expires_at));
        res.status(cached.status_code).type(cached.content_type).send(cached.body);
        return;
      }
    }

    try {
      const { statusCode, body, contentType } = await fetchFn(req);

      if (ttl > 0 && (statusCode < 300 || statusCode === 404)) {
        setCached({
          cacheKey,
          method: req.method,
          path: req.originalUrl,
          statusCode,
          body,
          contentType,
          ttlSeconds: ttl,
        });
      }

      res.set("X-Cache", "MISS");
      res.status(statusCode).type(contentType).send(body);
    } catch (err) {
      const statusCode = err?.statusCode && err.statusCode >= 400 ? err.statusCode : 502;
      res.set("X-Cache", "MISS");
      res.status(statusCode).json({
        status: statusCode,
        type: err?.name || "Error",
        message: err?.message || "Unexpected error while handling request",
      });
    }
  };
}

/**
 * Same cache-or-produce logic as `cachedHandler`, but as a plain async
 * function instead of Express middleware — so route handlers that need to
 * fetch+cache *other* resources internally (e.g. the character search
 * endpoint enriching each result with its full cached detail page) can
 * reuse the exact same SQLite cache entries as the dedicated routes for
 * those resources, instead of re-scraping or duplicating cache logic.
 *
 * `produce()` should return a plain JS value; it gets JSON-stringified as
 * `{ data: ... }` to match what `cachedScrape`-based routes store, so a
 * cache entry written by one path can be read by the other.
 */
export async function getOrProduceJson(cacheKey, ttlSeconds, produce) {
  const ttl = ttlSeconds ?? config.cacheTtl.default;

  if (ttl > 0) {
    const cached = getCached(cacheKey);
    if (cached && !cached.isExpired && cached.status_code < 300) {
      return JSON.parse(cached.body).data;
    }
  }

  const data = await produce();
  if (ttl > 0) {
    setCached({
      cacheKey,
      method: "GET",
      path: cacheKey,
      statusCode: 200,
      body: JSON.stringify({ data }),
      contentType: "application/json",
      ttlSeconds: ttl,
    });
  }
  return data;
}
