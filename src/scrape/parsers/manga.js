import * as cheerio from "cheerio";
import {
  readInfoPanel,
  parseCount,
  parseFloatOrNull,
  parseRank,
  parseAiredRange,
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

function findLabelBlock($, label) {
  return $(".spaceit_pad, .spaceit").filter((_, el) => {
    const t = $(el).find(".dark_text").first().text().replace(/:\s*$/, "").trim();
    return t === label;
  });
}

function linksForLabel($, label) {
  const block = findLabelBlock($, label);
  const out = [];
  block.find("a").each((_, a) => {
    const href = $(a).attr("href");
    // MAL shows "None found, <a href='.../dbchanges.php?...'>add some</a>"
    // for empty fields — never a real entry, always skip it (same pattern
    // confirmed on anime pages, e.g. an empty Licensors field).
    if (href?.includes("dbchanges.php")) return;
    const name = $(a).text().trim();
    if (!name) return;
    out.push({
      mal_id: idFromHref(href),
      type: href?.includes("/anime/") ? "anime" : "manga",
      name,
      url: href?.startsWith("http") ? href : `https://myanimelist.net${href || ""}`,
    });
  });
  return out;
}

/** Tries several label spellings (MAL uses "Genre:" singular for exactly one genre). */
function linksForAnyLabel($, labels) {
  for (const label of labels) {
    const found = linksForLabel($, label);
    if (found.length) return found;
  }
  return [];
}

/**
 * Authors block is "<a>Name</a> (Role)[, <a>Name2</a> (Role2)]" — walks the
 * label block's raw child nodes in order so each name pairs with its own
 * trailing "(Role)" text instead of grabbing just the links.
 */
function parseAuthors($, block) {
  const out = [];
  let current = null;
  block.contents().each((_, node) => {
    if (node.type === "tag" && node.name === "a") {
      const $a = $(node);
      const href = $a.attr("href");
      if (href?.includes("dbchanges.php")) {
        current = null;
        return;
      }
      current = {
        mal_id: idFromHref(href),
        name: $a.text().trim(),
        role: null,
        url: href?.startsWith("http") ? href : `https://myanimelist.net${href || ""}`,
      };
      out.push(current);
    } else if (node.type === "text" && current) {
      const roleMatch = node.data.match(/\(([^)]+)\)/);
      if (roleMatch) current.role = roleMatch[1].trim();
    }
  });
  return out;
}

export function parseMangaFull(html, id) {
  const $ = cheerio.load(html);

  const title = safe(() => extractTitle($));

  const info = safe(() => readInfoPanel($, "#content"), {});

  const synopsisRaw = safe(() => extractSynopsisRaw($), "");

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
    safe(() => $('img[itemprop="image"]').first().attr("src"));

  const scoreText = safe(() => $('[itemprop="ratingValue"]').first().text().trim());
  const scoredByText = safe(() => $('[itemprop="ratingCount"]').first().text().trim());

  const genres = safe(() => linksForAnyLabel($, ["Genres", "Genre"]), []);
  const themes = safe(() => linksForAnyLabel($, ["Themes", "Theme"]), []);
  const demographics = safe(() => linksForAnyLabel($, ["Demographics", "Demographic"]), []);
  const authors = safe(() => parseAuthors($, findLabelBlock($, "Authors")), []);
  const serializations = safe(() => linksForLabel($, "Serialization"), []);

  const synonymsStr = info["Synonyms"];
  const titleSynonyms = synonymsStr
    ? synonymsStr.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  const publishedRange = parseAiredRange(info["Published"]);

  // Related entries — same `table.entries-table` structure confirmed on
  // anime pages; manga pages use it too (e.g. "Adaptation" -> the anime).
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
            type: href?.includes("/anime/") ? "anime" : "manga",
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
    url: `https://myanimelist.net/manga/${id}`,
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
    chapters: info["Chapters"] ? parseCount(info["Chapters"]) : null,
    volumes: info["Volumes"] ? parseCount(info["Volumes"]) : null,
    status: info["Status"] || null,
    publishing: info["Status"] === "Publishing",
    published: {
      from: publishedRange.from,
      to: publishedRange.to,
      string: publishedRange.string || info["Published"] || null,
    },
    score: parseFloatOrNull(scoreText),
    scored_by: parseCount(scoredByText),
    rank: parseRank(info["Ranked"]),
    popularity: parseRank(info["Popularity"]),
    members: parseCount(info["Members"]),
    favorites: parseCount(info["Favorites"]),
    synopsis,
    background,
    authors,
    serializations,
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
