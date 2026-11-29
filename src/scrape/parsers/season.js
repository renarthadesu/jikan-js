import * as cheerio from "cheerio";
import { idFromHref, parseFloatOrNull } from "../parseHelpers.js";

/**
 * Parses https://myanimelist.net/anime/season and
 * https://myanimelist.net/anime/season/{year}/{season}.
 * Each entry lives in a `.seasonal-anime` block.
 */
export function parseSeasonalAnime(html) {
  const $ = cheerio.load(html);
  const out = [];

  $(".seasonal-anime").each((_, el) => {
    try {
      const $el = $(el);
      const titleLink = $el.find(".link-title, .title a").first();
      const href = titleLink.attr("href") || $el.find('a[href*="/anime/"]').first().attr("href");
      if (!href) return;
      const id = idFromHref(href);
      const title = titleLink.text().trim();

      const image =
        $el.find("img").first().attr("data-src") || $el.find("img").first().attr("src") || null;

      const genres = [];
      $el.find(".genres-inner a, .genre").each((__, a) => {
        const name = $(a).text().trim();
        const gHref = $(a).attr("href");
        if (name) {
          genres.push({
            mal_id: idFromHref(gHref),
            type: "anime",
            name,
            url: gHref?.startsWith("http") ? gHref : `https://myanimelist.net${gHref || ""}`,
          });
        }
      });

      const scoreText = $el.find(".score, .scormem-item.score span").first().text().trim();
      const synopsis = $el.find(".synopsis .preline, .synopsis").first().text().trim() || null;
      const type = $el.find(".property .caption:contains(Type)").next().text().trim() || null;

      out.push({
        mal_id: id,
        url: href.startsWith("http") ? href : `https://myanimelist.net${href}`,
        images: image ? { jpg: { image_url: image } } : null,
        title,
        type,
        score: parseFloatOrNull(scoreText),
        genres,
        synopsis,
      });
    } catch {
      // skip malformed entry
    }
  });

  return out;
}
