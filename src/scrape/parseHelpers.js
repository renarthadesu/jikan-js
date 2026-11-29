/**
 * Shared helpers for turning MAL's HTML into Jikan-v4-shaped JSON.
 *
 * MAL's anime/manga detail pages lay most facts out as:
 *   <div class="spaceit_pad"><span class="dark_text">Label:</span> Value</div>
 * These helpers read that pattern generically instead of hard-coding one
 * selector per field, which is a bit more resilient to minor markup drift.
 */

/** Extracts trailing text of a node after removing its child elements' text. */
export function ownText($, el) {
  return $(el)
    .clone()
    .children()
    .remove()
    .end()
    .text()
    .trim();
}

/**
 * Builds jpg/webp image variants from one raw MAL CDN image URL, following
 * the pattern confirmed against live pages: a thumbnail URL like
 * ".../r/42x62/images/anime/4/89877.webp?s=HASH" has the same base path
 * and query hash as the full-size jpg/webp — just strip the "/r/WxH/"
 * resize-proxy segment and swap extension; "t"/"l" suffixes before the
 * extension give the small/large variants (e.g. "89877t.jpg", "89877l.jpg").
 */
export function buildImageVariants(rawUrl) {
  if (!rawUrl) return null;
  const [pathPart, query] = rawUrl.split("?");
  const queryStr = query ? `?${query}` : "";
  const cleanedPath = pathPart.replace(/\/r\/\d+x\d+\//, "/");
  const base = cleanedPath.replace(/\.(jpg|jpeg|png|webp)$/i, "");
  const mk = (suffix, ext) => `${base}${suffix}.${ext}${queryStr}`;
  return {
    jpg: {
      image_url: mk("", "jpg"),
      small_image_url: mk("t", "jpg"),
      large_image_url: mk("l", "jpg"),
    },
    webp: {
      image_url: mk("", "webp"),
      small_image_url: mk("t", "webp"),
      large_image_url: mk("l", "webp"),
    },
  };
}

/**
 * Anime and manga pages use genuinely different header markup — confirmed
 * against live pages:
 *  - Anime: `<h1 class="title-name h1_bold_none"><strong>Title</strong></h1>`
 *  - Manga: `<h1 class="h1 edit-info"><span itemprop="name">Title<br>
 *    <span class="title-english">EN Title</span></span>...<div>edit
 *    form...</div></h1>` — note the edit-form dropdown is also *inside*
 *    this h1, so naively taking the whole h1's text (as a fallback)
 *    pulls in "Edit / What would you like to edit? / Synopsis
 *    Background..." noise.
 * Tries the anime pattern, then the manga pattern (stripping the nested
 * English/Japanese sub-spans), then falls back to the whole h1 with
 * form/div noise stripped out first.
 */
export function extractTitle($) {
  const animeStyle = $("h1.title-name strong").first().text().trim();
  if (animeStyle) return animeStyle;

  const nameSpan = $('span[itemprop="name"]').first();
  if (nameSpan.length) {
    const clone = nameSpan.clone();
    clone.find(".title-english, .title-japanese").remove();
    const t = clone.text().trim();
    if (t) return t;
  }

  const h1 = $("h1").first().clone();
  h1.find("div, form, select, option, a").remove();
  return h1.text().trim();
}

/**
 * Synopsis lives at `[itemprop="description"]`, but the TAG differs: a
 * `<p>` on anime pages, a `<span>` on manga pages (confirmed against live
 * pages) — match on the attribute alone rather than assuming the tag.
 */
export function extractSynopsisRaw($) {
  const node = $('[itemprop="description"]').first();
  node.find("br").replaceWith("\n");
  return node.text().trim();
}

/**
 * Builds a map of { "Type": "TV", "Episodes": "26", ... } from every
 * `.spaceit_pad` block whose first child is `.dark_text` (the label).
 */
export function readInfoPanel($, root) {
  const map = {};
  $(root)
    .find(".spaceit_pad, .spaceit")
    .each((_, el) => {
      const label = $(el).find(".dark_text").first().text().replace(/:\s*$/, "").trim();
      if (!label) return;
      // Text of the block minus the label itself. Some fields (notably
      // "Ranked:") embed a footnote marker + explanatory blurb as a nested
      // <sup> and <div class="statistics-info">, e.g.
      // "Ranked:</span> #385<sup>2</sup><div class='statistics-info'>...</div>" —
      // confirmed against a live page, where leaving those in place
      // corrupted the rank number (concatenated digits from the footnote
      // text). Strip nested <div>/<sup> before reading the value.
      const clone = $(el).clone();
      clone.find(".dark_text, div, sup").remove();
      const value = clone.text().trim();
      map[label] = value;
    });
  return map;
}

/** "1,055,270" -> 1055270. Returns null if not a parseable number. */
export function parseCount(str) {
  if (!str) return null;
  const n = Number(String(str).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && str.match(/\d/) ? n : null;
}

/** "8.75" -> 8.75, "N/A" -> null */
export function parseFloatOrNull(str) {
  if (!str) return null;
  const cleaned = String(str).trim();
  if (!cleaned || /^n\/?a$/i.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** "#482" -> 482 */
export function parseRank(str) {
  if (!str) return null;
  const n = Number(String(str).replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Parses MAL date strings like "Apr 3, 1998" or "1998" into
 * Jikan's { day, month, year } shape. Returns nulls if unparseable
 * (e.g. "Not available", "?").
 */
export function parseMalDate(str) {
  if (!str) return { day: null, month: null, year: null };
  const s = str.trim();
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const full = s.match(/^([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4})$/);
  if (full) {
    const month = months.indexOf(full[1]) + 1;
    return { day: Number(full[2]), month: month || null, year: Number(full[3]) };
  }
  const monthYear = s.match(/^([A-Za-z]{3})\s+(\d{4})$/);
  if (monthYear) {
    const month = months.indexOf(monthYear[1]) + 1;
    return { day: null, month: month || null, year: Number(monthYear[2]) };
  }
  const yearOnly = s.match(/^(\d{4})$/);
  if (yearOnly) return { day: null, month: null, year: Number(yearOnly[1]) };
  return { day: null, month: null, year: null };
}

/** "Apr 3, 1998 to Apr 24, 1999" -> { from, to, string } */
export function parseAiredRange(str) {
  if (!str) return { from: null, to: null, string: null };
  const s = str.trim();
  if (/^not available$/i.test(s)) return { from: null, to: null, string: "Not available" };
  const parts = s.split(/\s+to\s+/);
  const fromDate = parseMalDate(parts[0]);
  const toDate = parts[1] ? parseMalDate(parts[1]) : { day: null, month: null, year: null };
  return {
    from: toIsoOrNull(fromDate),
    to: parts[1] ? toIsoOrNull(toDate) : null,
    string: s,
  };
}

function toIsoOrNull({ day, month, year }) {
  if (!year) return null;
  const mm = String(month || 1).padStart(2, "0");
  const dd = String(day || 1).padStart(2, "0");
  return `${year}-${mm}-${dd}T00:00:00+00:00`;
}

/** "24 min. per ep." / "1 hr. 30 min." -> minutes (number) or null */
export function parseDurationMinutes(str) {
  if (!str) return null;
  const hrMatch = str.match(/(\d+)\s*hr/);
  const minMatch = str.match(/(\d+)\s*min/);
  const hours = hrMatch ? Number(hrMatch[1]) : 0;
  const mins = minMatch ? Number(minMatch[1]) : 0;
  const total = hours * 60 + mins;
  return total > 0 ? total : null;
}

/** Extracts mal_id from an href like "/anime/1/Cowboy_Bebop" or ".../genre/1/Action" */
export function idFromHref(href) {
  if (!href) return null;
  const m = href.match(/\/(\d+)(\/|$)/);
  return m ? Number(m[1]) : null;
}

/** Builds { mal_id, type, name, url } entries from a list of `<a>` tags (genres/themes/etc). */
export function linksToEntities($, els, type) {
  const out = [];
  els.each((_, a) => {
    const href = $(a).attr("href");
    const name = $(a).text().trim();
    if (!name || !href) return;
    out.push({ mal_id: idFromHref(href), type, name, url: href.startsWith("http") ? href : `https://myanimelist.net${href}` });
  });
  return out;
}

/** Splits a comma-separated list of `<a>` name links (e.g. Studios, Producers) into name/url pairs. */
export function linksToNamed($, els) {
  const out = [];
  els.each((_, a) => {
    const href = $(a).attr("href");
    const name = $(a).text().trim();
    if (!name || !href) return;
    out.push({ mal_id: idFromHref(href), name, url: href.startsWith("http") ? href : `https://myanimelist.net${href}` });
  });
  return out;
}
