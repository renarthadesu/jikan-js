import * as cheerio from "cheerio";
import { idFromHref, parseFloatOrNull, parseCount } from "../parseHelpers.js";

/**
 * Parses https://myanimelist.net/anime.php?cat=anime&q={query} (and the
 * manga.php equivalent). Confirmed against live pages that MAL renders TWO
 * different layouts for these, and — unlike character search, where page 1
 * is the card grid — here it's the other way around on the one sample
 * checked: page 1 used the classic table, page 2 (`show=50`) used the card
 * grid. Rather than assume which page gets which, this tries both layouts
 * every time and merges whatever it finds:
 *  - Table layout: `tr > td.borderClass` — td[0]=image-only link (no
 *    text), td[1]=the actual title link + `.pt4` synopsis (with a
 *    trailing "read more." link to strip), td[2]=Type, td[3]=episodes/
 *    volumes, td[4]=score. The image link being first (empty text) is why
 *    naively taking "the first /anime/ link" in a row silently produces
 *    zero results — every row's title comes out empty.
 *  - Card layout: `div.box-unit1 > a.box-unit1-btn` wrapping the whole
 *    card — `li.title`, a "Score" li, a `dd` with "TV 25eps"-style text,
 *    and `li.text` synopsis.
 */
function parseSearchResults(html, kind) {
  const $ = cheerio.load(html);
  const results = [];
  const seen = new Set();

  // --- Layout A: table rows ---
  $("tr").each((_, tr) => {
    const $tr = $(tr);
    const links = $tr
      .find(`a[href*="/${kind}/"]`)
      .filter((__, a) => new RegExp(`/${kind}/\\d+`).test($(a).attr("href") || ""));
    let nameLink = null;
    links.each((__, a) => {
      if (!nameLink && $(a).text().trim()) nameLink = $(a);
    });
    if (!nameLink) return;

    const href = nameLink.attr("href");
    const id = idFromHref(href);
    if (!id || seen.has(id)) return;
    const title = nameLink.text().trim();
    if (!title) return;
    seen.add(id);

    const image = $tr.find("img").first().attr("data-src") || $tr.find("img").first().attr("src") || null;

    const tds = $tr.find("td");
    const type = tds.eq(2).text().trim() || null;
    const scoreText = tds.eq(4).text().trim();

    const synopsisTd = tds.eq(1).find(".pt4").first();
    let synopsis = null;
    if (synopsisTd.length) {
      const clone = synopsisTd.clone();
      clone.find("a").remove(); // drop the trailing "read more." link
      synopsis = clone.text().trim().replace(/\.\.\.$/, "…") || null;
    }

    results.push({
      mal_id: id,
      url: href.startsWith("http") ? href : `https://myanimelist.net${href}`,
      images: image ? { jpg: { image_url: image } } : null,
      title,
      type,
      score: parseFloatOrNull(scoreText),
      synopsis,
    });
  });

  // --- Layout B: card grid ---
  $("div.box-unit1").each((_, card) => {
    const $card = $(card);
    const link = $card.find("a.box-unit1-btn").first();
    const href = link.attr("href");
    if (!href) return;
    const id = idFromHref(href);
    if (!id || seen.has(id)) return;

    const title = $card.find("li.title").first().text().trim();
    if (!title) return;
    seen.add(id);

    const image = $card.find("img").first().attr("data-src") || $card.find("img").first().attr("src") || null;
    const scoreText = $card
      .find("li")
      .filter((__, el) => /Score/i.test($(el).text()))
      .first()
      .text()
      .replace(/Score/i, "")
      .trim();
    const typeInfo = $card.find("dd").first().text().trim(); // e.g. "TV 25eps"
    const type = typeInfo.split(/\s+/)[0] || null;
    const synopsis = $card.find("li.text").first().text().trim() || null;

    results.push({
      mal_id: id,
      url: href.startsWith("http") ? href : `https://myanimelist.net${href}`,
      images: image ? { jpg: { image_url: image } } : null,
      title,
      type,
      score: parseFloatOrNull(scoreText),
      synopsis,
    });
  });

  return results;
}

export function parseAnimeSearch(html) {
  return parseSearchResults(html, "anime");
}

export function parseMangaSearch(html) {
  return parseSearchResults(html, "manga");
}

/**
 * Parses https://myanimelist.net/character.php?cat=character&q={query}.
 * See parseSearchResults() above for the general table/card dual-layout
 * story — characters happened to show page1=card/page2=table (the
 * opposite of anime/manga on the pages checked), which is exactly why
 * both layouts are always tried rather than picked by page number.
 */
export function parseCharacterSearch(html) {
  const $ = cheerio.load(html);
  const results = [];
  const seen = new Set();

  // --- Layout A: table rows ---
  $("tr").each((_, tr) => {
    const $tr = $(tr);
    const characterLinks = $tr
      .find('a[href*="/character/"]')
      .filter((__, a) => /\/character\/\d+/.test($(a).attr("href") || ""));
    let nameLink = null;
    characterLinks.each((__, a) => {
      if (!nameLink && $(a).text().trim()) nameLink = $(a);
    });
    if (!nameLink) return;

    const href = nameLink.attr("href");
    const id = idFromHref(href);
    if (!id || seen.has(id)) return;
    const name = nameLink.text().trim();
    if (!name) return;
    seen.add(id);

    const image =
      $tr.find("img").first().attr("data-src") || $tr.find("img").first().attr("src") || null;

    const anime = [];
    const manga = [];
    $tr
      .find("td")
      .last()
      .find("a")
      .each((__, a) => {
        const h = $(a).attr("href") || "";
        const t = $(a).text().trim();
        if (!t) return;
        const entry = { mal_id: idFromHref(h), title: t, url: h.startsWith("http") ? h : `https://myanimelist.net${h}` };
        if (/\/anime\//.test(h)) anime.push(entry);
        else if (/\/manga\//.test(h)) manga.push(entry);
      });

    results.push({
      mal_id: id,
      url: href.startsWith("http") ? href : `https://myanimelist.net${href}`,
      images: image ? { jpg: { image_url: image } } : null,
      name,
      favorites: null,
      anime,
      manga,
    });
  });

  // --- Layout B: card grid ---
  $("div.box-unit5").each((_, card) => {
    const $card = $(card);
    const link = $card.find("a.box-unit5-btn").first();
    const href = link.attr("href");
    if (!href) return;
    const id = idFromHref(href);
    if (!id || seen.has(id)) return;

    const name = $card.find("li.name").first().text().trim();
    if (!name) return;
    seen.add(id);

    const image = $card.find("img").first().attr("data-src") || $card.find("img").first().attr("src") || null;

    const favText = $card.find("li.position").first().text().trim();
    const favMatch = favText.match(/([\d,]+)\s*Favorites/i);
    const favorites = favMatch ? parseCount(favMatch[1]) : null;

    results.push({
      mal_id: id,
      url: href.startsWith("http") ? href : `https://myanimelist.net${href}`,
      images: image ? { jpg: { image_url: image } } : null,
      name,
      favorites,
      anime: [],
      manga: [],
    });
  });

  return results;
}

/**
 * Parses https://myanimelist.net/people.php?cat=person&q={query}.
 * Confirmed against a live page: much simpler than the others — just a
 * 2-column table, td[0]=image-only link, td[1]=the name link. Same
 * "image link first" pitfall applies, so the same non-empty-text filter
 * is used to find the real name link.
 */
export function parsePeopleSearch(html) {
  const $ = cheerio.load(html);
  const results = [];
  const seen = new Set();

  $("tr").each((_, tr) => {
    const $tr = $(tr);
    const links = $tr
      .find('a[href*="/people/"]')
      .filter((__, a) => /\/people\/\d+/.test($(a).attr("href") || ""));
    let nameLink = null;
    links.each((__, a) => {
      if (!nameLink && $(a).text().trim()) nameLink = $(a);
    });
    if (!nameLink) return;

    const href = nameLink.attr("href");
    const id = idFromHref(href);
    if (!id || seen.has(id)) return;
    const name = nameLink.text().trim();
    if (!name) return;
    seen.add(id);

    const image = $tr.find("img").first().attr("data-src") || $tr.find("img").first().attr("src") || null;

    results.push({
      mal_id: id,
      url: href.startsWith("http") ? href : `https://myanimelist.net${href}`,
      images: image ? { jpg: { image_url: image } } : null,
      name,
    });
  });

  return results;
}
