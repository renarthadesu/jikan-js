import * as cheerio from "cheerio";
import { idFromHref, parseCount, buildImageVariants } from "../parseHelpers.js";

/**
 * Confirmed against a full live page (myanimelist.net/character/152119/Rin_Shima):
 *
 * - Header: `<h2 class="normal_header">Name <span><small>(Kanji)</small></span></h2>`
 * - `about`: plain text + <br> siblings directly after that </h2> — NOT
 *   inside any <td>. Ends at the first non-<br> element sibling (in
 *   practice, an ad <div> whose class is auto-generated/unstable per load,
 *   so the stop condition is "any element that isn't <br>", not that class).
 * - Main portrait image: `<meta property="og:image">` — full-size, more
 *   reliable than hunting for the lazy-loaded <img> tag.
 * - Animeography/Mangaography: `<div class="normal_header character-anime">`
 *   / `character-manga` heading, followed by one <table> whose rows are
 *   `td[0]=poster` `td[1]=<a>Title</a><div class="spaceit_pad">...<small>Role</small></div>`.
 * - Voice Actors: `<div class="normal_header">Voice Actors</div>` followed
 *   by a SEPARATE single-row <table> per voice actor (not one table with
 *   many rows) — `td[0]=photo` `td[1]=<a>Name</a><div><small>Language</small></div>`.
 *
 * Field names/shape match Jikan's CharacterResource::toArray(): mal_id,
 * url, images, name, name_kanji, nicknames, favorites, about, anime, manga, voices.
 */
export function parseCharacterFull(html, id) {
  const $ = cheerio.load(html);

  const h2 = $("h2.normal_header").first();
  const headerText = h2.length ? h2.text().trim() : $("h1").first().text().trim();

  // "Rin Shima (志摩 リン)" -> name + name_kanji. Anchor on the *trailing*
  // "(...)" since some names legitimately contain parentheses elsewhere.
  let name = headerText || null;
  let nameKanji = null;
  const kanjiMatch = headerText.match(/^(.*)\(([^()]+)\)\s*$/);
  if (kanjiMatch) {
    name = kanjiMatch[1].trim();
    nameKanji = kanjiMatch[2].trim();
  }

  // Main portrait: og:image meta is full-size and far more reliable than
  // chasing the lazy-loaded <img> tag's data-src through picSurround divs.
  const ogImage = $('meta[property="og:image"]').attr("content");
  const imageVariants = buildImageVariants(ogImage);
  const images = imageVariants
    ? {
        jpg: { image_url: imageVariants.jpg.image_url },
        webp: { image_url: imageVariants.webp.image_url, small_image_url: imageVariants.webp.small_image_url },
      }
    : null;

  const favoritesText = $("body").text();
  const favoritesMatch = favoritesText.match(/Member Favorites:\s*([\d,]+)/);
  const favorites = favoritesMatch ? parseCount(favoritesMatch[1]) : null;

  // Nicknames live in the page's <h1> title, not near the h2 — confirmed
  // against a live page: `<h1 class="title-name"><strong>Rin "Shimarin" Shima</strong></h1>`.
  // Any quoted substrings there are nicknames.
  const h1Text = $("h1.title-name").first().text().trim();
  const nicknames = [...h1Text.matchAll(/"([^"]+)"/g)].map((m) => m[1]);

  // `about`: walk raw sibling nodes right after </h2>. Text nodes contribute
  // their text, <br> becomes a newline, and the FIRST element that isn't a
  // <br> (an ad <div> in practice) ends the section.
  let about = null;
  if (h2.length) {
    const parts = [];
    let node = h2.get(0).next;
    while (node) {
      if (node.type === "tag") {
        if (node.name === "br") {
          parts.push("\n");
          node = node.next;
          continue;
        }
        break; // any other element = end of the about text
      }
      if (node.type === "text") parts.push(node.data);
      node = node.next;
    }
    const joined = parts
      .join("")
      .replace(/[ \t]*\n[ \t]*/g, "\n") // trim whitespace hugging newlines
      .replace(/\n{2,}/g, "\n\n") // collapse runs of blank lines to exactly one
      .trim();
    about = joined || null;
    if (about && /^no biography/i.test(about)) about = null;
  }

  const anime = parseWorkTable($, "div.character-anime", "anime");
  const manga = parseWorkTable($, "div.character-manga", "manga");
  const voices = parseVoiceActors($);

  return {
    mal_id: Number(id),
    url: $('meta[property="og:url"]').attr("content") || `https://myanimelist.net/character/${id}`,
    images,
    name,
    name_kanji: nameKanji,
    nicknames,
    favorites,
    about,
    anime,
    manga,
    voices,
    _scraped: true,
    _scraped_at: new Date().toISOString(),
  };
}

/** Shared by Animeography/Mangaography: heading -> next <table> -> rows. */
function parseWorkTable($, headingSelector, kind) {
  const heading = $(headingSelector).first();
  if (!heading.length) return [];
  const table = heading.nextAll("table").first();
  if (!table.length) return [];

  const out = [];
  table.find("tr").each((_, tr) => {
    const $tr = $(tr);
    const link = $tr.find("td").eq(1).find("a").first();
    const href = link.attr("href");
    if (!href) return;
    const title = link.text().trim();
    const role = $tr.find("td").eq(1).find("small").last().text().trim() || null;
    const thumb = $tr.find("img").first().attr("data-src") || $tr.find("img").first().attr("src");
    const variants = buildImageVariants(thumb);

    out.push({
      role,
      [kind]: {
        mal_id: idFromHref(href),
        url: href.startsWith("http") ? href : `https://myanimelist.net${href}`,
        images: variants,
        title,
      },
    });
  });
  return out;
}

/** Voice Actors: heading -> a run of single-row <table>s, one per VA. */
function parseVoiceActors($) {
  const heading = $("div.normal_header")
    .filter((_, el) => $(el).text().trim() === "Voice Actors")
    .first();
  if (!heading.length) return [];

  const out = [];
  heading.nextAll("table").each((_, table) => {
    const $table = $(table);
    const link = $table.find("td").eq(1).find("a").first();
    const href = link.attr("href");
    if (!href) return;
    const vaName = link.text().trim();
    const language = $table.find("td").eq(1).find("small").first().text().trim() || null;
    const thumb = $table.find("img").first().attr("data-src") || $table.find("img").first().attr("src");
    const variants = buildImageVariants(thumb);

    out.push({
      person: {
        mal_id: idFromHref(href),
        url: href.startsWith("http") ? href : `https://myanimelist.net${href}`,
        images: variants ? { jpg: { image_url: variants.jpg.image_url } } : null,
        name: vaName,
      },
      language,
    });
  });
  return out;
}
