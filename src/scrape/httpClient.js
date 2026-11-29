import { config } from "../config.js";

/**
 * MyAnimeList actively blocks/throttles obvious scrapers. This client:
 *  - sends browser-like headers
 *  - enforces a minimum delay between requests (politeness, not a hack)
 *  - retries with backoff on 429/503 (rate limited / temporarily blocked)
 *  - throws a typed error the parsers/routes can turn into a clean HTTP status
 */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

let lastRequestAt = 0;
let chain = Promise.resolve();

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Serializes all outbound scrape requests through one queue with a minimum gap. */
function throttled(fn) {
  const run = async () => {
    const now = Date.now();
    const elapsed = now - lastRequestAt;
    const minGap = config.scrapeMinDelayMs;
    if (elapsed < minGap) await wait(minGap - elapsed);
    lastRequestAt = Date.now();
    return fn();
  };
  const result = chain.then(run, run);
  // Keep the chain alive even if this request rejects.
  chain = result.catch(() => {});
  return result;
}

export class ScrapeHttpError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "ScrapeHttpError";
    this.statusCode = statusCode;
  }
}

/**
 * Fetches a MyAnimeList page. Returns `{ html, url }` — `url` is the final
 * URL after following any redirects, which matters for search pages: when
 * a MAL search matches exactly one result, MAL itself 302-redirects
 * straight to that item's detail page instead of rendering a results list
 * (confirmed live behavior). Callers that need to detect that use
 * `fetchMalPage`; everything else can keep using `fetchMalHtml` below.
 * @param {string} pathAndQuery e.g. "/anime/1" or "/anime.php?q=naruto"
 */
export async function fetchMalPage(pathAndQuery) {
  const url = `${config.malBaseUrl}${pathAndQuery}`;

  return throttled(async () => {
    let attempt = 0;
    // 1 initial try + up to scrapeMaxRetries retries on 429/503.
    while (true) {
      attempt++;
      let res;
      try {
        res = await fetch(url, {
          headers: {
            "User-Agent": UA,
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
          },
        });
      } catch (err) {
        throw new ScrapeHttpError(`Network error fetching ${url}: ${err.message}`, 502);
      }

      if (res.status === 429 || res.status === 503) {
        if (attempt > config.scrapeMaxRetries) {
          throw new ScrapeHttpError(
            `MAL returned ${res.status} for ${url} after ${attempt} attempts (rate limited/blocked)`,
            502
          );
        }
        const backoffMs = config.scrapeMinDelayMs * 2 ** attempt;
        await wait(backoffMs);
        continue;
      }

      if (res.status === 404) {
        throw new ScrapeHttpError(`MAL returned 404 for ${url}`, 404);
      }

      if (!res.ok) {
        throw new ScrapeHttpError(`MAL returned ${res.status} for ${url}`, 502);
      }

      const html = await res.text();
      return { html, url: res.url || url };
    }
  });
}

/**
 * Same as `fetchMalPage` but returns just the HTML — the common case for
 * detail-page fetches that don't care about redirect targets.
 * @param {string} pathAndQuery e.g. "/anime/1" or "/anime.php?q=naruto"
 */
export async function fetchMalHtml(pathAndQuery) {
  const { html } = await fetchMalPage(pathAndQuery);
  return html;
}
