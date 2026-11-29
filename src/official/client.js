import { config } from "../config.js";

/**
 * Thin client for the OFFICIAL MyAnimeList API v2
 * (https://myanimelist.net/apiconfig/references/api/v2).
 *
 * Only covers the endpoints that work with a bare Client ID
 * (no OAuth user token needed): anime search/detail/ranking/season,
 * manga search/detail/ranking. Get a Client ID at:
 *   https://myanimelist.net/apiconfig -> Create ID -> "other" app type
 */

export class MalApiError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "MalApiError";
    this.statusCode = statusCode;
  }
}

let lastRequestAt = 0;
let chain = Promise.resolve();
function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function throttled(fn) {
  const run = async () => {
    const elapsed = Date.now() - lastRequestAt;
    if (elapsed < config.officialMinDelayMs) await wait(config.officialMinDelayMs - elapsed);
    lastRequestAt = Date.now();
    return fn();
  };
  const result = chain.then(run, run);
  chain = result.catch(() => {});
  return result;
}

export function hasClientId() {
  return Boolean(config.malClientId);
}

/**
 * GET against the official API. `path` includes leading slash, e.g.
 * "/anime/1" or "/anime?q=naruto&limit=10".
 */
export async function malApiGet(path) {
  if (!hasClientId()) {
    throw new MalApiError(
      "MAL_CLIENT_ID is not set. Register a Client ID at https://myanimelist.net/apiconfig " +
        "(app type: other / no redirect URI needed for read-only client_auth endpoints) and " +
        "put it in .env as MAL_CLIENT_ID.",
      500
    );
  }

  return throttled(async () => {
    const url = `${config.officialApiBaseUrl}${path}`;
    let res;
    try {
      res = await fetch(url, { headers: { "X-MAL-CLIENT-ID": config.malClientId } });
    } catch (err) {
      throw new MalApiError(`Network error calling official MAL API: ${err.message}`, 502);
    }

    const text = await res.text();
    if (!res.ok) {
      let message = text;
      try {
        message = JSON.parse(text)?.message || text;
      } catch {
        /* not json */
      }
      throw new MalApiError(`Official MAL API returned ${res.status}: ${message}`, res.status === 404 ? 404 : 502);
    }

    try {
      return JSON.parse(text);
    } catch {
      throw new MalApiError("Official MAL API returned non-JSON response", 502);
    }
  });
}
