import * as cheerio from "cheerio";
import { idFromHref, parseFloatOrNull } from "../parseHelpers.js";

/**
 * Parses https://myanimelist.net/topanime.php and /topmanga.php.
 * Row structure: tr.ranking-list > td.rank (rank number), td.title
 * (poster + link + info block), td.score (score-label).
 */
export function parseTopList(html, kind) {
  const $ = cheerio.load(html);
  const out = [];

  $("tr.ranking-list").each((_, tr) => {
    try {
      const $tr = $(tr);
      const rankText = $tr.find(".rank .top-anime-rank-text, .rank").first().text().trim();
      const rank = Number(rankText.replace(/[^\d]/g, "")) || null;

      const titleLink = $tr.find("td.title a.hoverinfo_trigger").first();
      const href = titleLink.attr("href");
      if (!href) return;
      const id = idFromHref(href);
      const title = titleLink.find("strong").text().trim() || titleLink.text().trim();

      const image =
        $tr.find("td.title img").first().attr("data-src") ||
        $tr.find("td.title img").first().attr("src") ||
        null;

      const infoText = $tr.find("td.title .information").first().text().trim();
      // e.g. "TV (26 eps)\nApr 1998 - Apr 1999\n2,043,435 members"
      const infoLines = infoText.split("\n").map((s) => s.trim()).filter(Boolean);

      const scoreText = $tr.find("td.score .score-label").first().text().trim();

      out.push({
        mal_id: id,
        rank,
        url: href.startsWith("http") ? href : `https://myanimelist.net${href}`,
        images: image ? { jpg: { image_url: image } } : null,
        title,
        type: infoLines[0]?.split(" (")[0]?.trim() || null,
        info: infoLines.join(" · ") || null,
        score: parseFloatOrNull(scoreText),
      });
    } catch {
      // skip malformed row rather than failing the whole page
    }
  });

  return out;
}

export function parseTopAnime(html) {
  return parseTopList(html, "anime");
}

export function parseTopManga(html) {
  return parseTopList(html, "manga");
}
