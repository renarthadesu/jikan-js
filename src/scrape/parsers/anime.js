import * as cheerio from "cheerio";
import {
  readInfoPanel,
  parseCount,
  parseFloatOrNull,
  parseRank,
  parseAiredRange,
  parseDurationMinutes,
  idFromHref,
  extractTitle,
  extractSynopsisRaw,
} from "../parseHelpers.js";

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

/** Finds the `.spaceit_pad`/`.spaceit` block whose label matches `label` and returns its <a> tags. */
function linksForLabel($, label) {
  const block = $(".spaceit_pad, .spaceit").filter((_, el) => {
    const t = $(el).find(".dark_text").first().text().replace(/:\s*$/, "").trim();
    return t === label;
  });
  const out = [];
  block.find("a").each((_, a) => {
    const href = $(a).attr("href");
    // MAL shows "None found, <a href='.../dbchanges.php?...'>add some</a>"
    // for empty fields (confirmed against a live page — Yuru Camp△'s empty
    // Licensors field) — never a real entry, always skip it.
    if (href?.includes("dbchanges.php")) return;
    const name = $(a).text().trim();
    if (!name) return;
    out.push({
      mal_id: idFromHref(href),
      type: "anime",
      name,
      url: href?.startsWith("http") ? href : `https://myanimelist.net${href || ""}`,
    });
  });
  return out;
}

/**
 * Same as linksForLabel, but tries several label spellings and returns the
 * first one with results. Confirmed against a live page: MAL renders
 * "Genre:" (singular) instead of "Genres:" when there's exactly one genre
 * (e.g. an anime with only "Slice of Life") — the other list-y fields
 * (Producers/Licensors/Studios) were observed still plural with a single
 * entry, but the singular form is tried defensively for all of them in
 * case a given page does it differently.
 */
function linksForAnyLabel($, labels) {
  for (const label of labels) {
    const found = linksForLabel($, label);
    if (found.length) return found;
  }
  return [];
}

/**
 * "Thursdays at 23:00 (JST)" -> { day, time, timezone, string }. Mirrors
 * Jikan's own regex (`~(.*) at (.*) \(~`, hardcoded "Asia/Tokyo" timezone) —
 * confirmed against a live page (Yuru Camp△: "Thursdays at 23:00 (JST)").
 * Falls back to { day: null, time: null, timezone: null, string } for
 * values that don't match (e.g. "Unknown").
 */
function parseBroadcast(str) {
  if (!str) return null;
  const m = str.match(/^(.*) at (.*) \(/);
  if (!m) return { day: null, time: null, timezone: null, string: str };
  return { day: m[1].trim(), time: m[2].trim(), timezone: "Asia/Tokyo", string: str };
}

export function parseAnimeFull(html, id) {
  const $ = cheerio.load(html);

  const title = safe(() => extractTitle($));

  const info = safe(() => readInfoPanel($, "#content"), {});

  const synopsisRaw = safe(() => extractSynopsisRaw($), "");

  // On some pages "Background" is appended to the same paragraph after a
  // blank line — this only fires when that exact pattern is present, so it
  // stays a no-op (background: null) on pages without one, confirmed
  // against a live page with no background text.
  let synopsis = synopsisRaw;
  let background = null;
  const bgSplit = synopsisRaw.split(/\n\s*\n\s*Background\s*\n\s*\n/);
  if (bgSplit.length === 2) {
    synopsis = bgSplit[0].trim();
    background = bgSplit[1].trim();
  }
  if (/^no synopsis/i.test(synopsis) || !synopsis) synopsis = null;

  const image =
    safe(() => $('img[itemprop="image"]').first().attr("data-src")) ||
    safe(() => $('img[itemprop="image"]').first().attr("src")) ||
    safe(() => $(".leftside img").first().attr("data-src")) ||
    safe(() => $(".leftside img").first().attr("src"));

  const scoreText = safe(() => $('[itemprop="ratingValue"]').first().text().trim());
  const scoredByText = safe(() => $('[itemprop="ratingCount"]').first().text().trim());

  const genres = safe(() => linksForAnyLabel($, ["Genres", "Genre"]), []);
  const themes = safe(() => linksForAnyLabel($, ["Themes", "Theme"]), []);
  const demographics = safe(() => linksForAnyLabel($, ["Demographics", "Demographic"]), []);
  const studios = safe(() => linksForAnyLabel($, ["Studios", "Studio"]), []);
  const producers = safe(() => linksForAnyLabel($, ["Producers", "Producer"]), []);
  const licensors = safe(() => linksForAnyLabel($, ["Licensors", "Licensor"]), []);

  const synonymsStr = info["Synonyms"];
  const titleSynonyms = synonymsStr
    ? synonymsStr.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  const airedRange = parseAiredRange(info["Aired"]);

  // Related entries: confirmed against a live page — the authoritative
  // list (including entries hidden behind "More related entries") lives in
  // `table.entries-table`, not the old `table.anime_detail_related_anime`
  // (which no longer exists) and not the `.entry`/`.relation` card preview
  // above it (which only shows a partial subset).
  const relations = safe(() => {
    const out = [];
    $("table.entries-table tr").each((_, tr) => {
      const relation = $(tr).find("td").first().text().replace(/:\s*$/, "").trim();
      const entries = [];
      $(tr)
        .find("td ul.entries li a")
        .each((__, a) => {
          const href = $(a).attr("href");
          entries.push({
            mal_id: idFromHref(href),
            type: href?.includes("/manga/") ? "manga" : "anime",
            name: $(a).text().trim(),
            url: href?.startsWith("http") ? href : `https://myanimelist.net${href || ""}`,
          });
        });
      if (relation && entries.length) out.push({ relation, entry: entries });
    });
    return out;
  }, []);

  return {
    mal_id: Number(id),
    url: `https://myanimelist.net/anime/${id}`,
    images: image ? { jpg: { image_url: image, large_image_url: image } } : null,
    approved: true,
    titles: [
      { type: "Default", title },
      ...(info["English"] ? [{ type: "English", title: info["English"] }] : []),
      ...(info["Japanese"] ? [{ type: "Japanese", title: info["Japanese"] }] : []),
    ],
    title,
    title_english: info["English"] || null,
    title_japanese: info["Japanese"] || null,
    title_synonyms: titleSynonyms,
    type: info["Type"] || null,
    source: info["Source"] || null,
    episodes: info["Episodes"] ? parseCount(info["Episodes"]) : null,
    status: info["Status"] || null,
    airing: info["Status"] === "Currently Airing",
    aired: {
      from: airedRange.from,
      to: airedRange.to,
      string: airedRange.string || info["Aired"] || null,
    },
    duration: info["Duration"] || null,
    duration_minutes: parseDurationMinutes(info["Duration"]),
    rating: info["Rating"] || null,
    score: parseFloatOrNull(scoreText),
    scored_by: parseCount(scoredByText),
    rank: parseRank(info["Ranked"]),
    popularity: parseRank(info["Popularity"]),
    members: parseCount(info["Members"]),
    favorites: parseCount(info["Favorites"]),
    synopsis,
    background,
    season: safe(() => (info["Premiered"] || "").split(" ")[0].toLowerCase()) || null,
    year: safe(() => Number((info["Premiered"] || "").split(" ")[1])) || airedRange.string
      ? Number((airedRange.string || "").match(/\d{4}/)?.[0]) || null
      : null,
    broadcast: parseBroadcast(info["Broadcast"]),
    producers,
    licensors,
    studios,
    genres,
    themes,
    demographics,
    relations,
    _scraped: true,
    _scraped_at: new Date().toISOString(),
    _note:
      "Data scraped directly from myanimelist.net (Jikan API is down). " +
      "Field coverage is best-effort — please report missing/incorrect fields.",
  };
}
