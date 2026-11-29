import * as cheerio from "cheerio";
import { idFromHref, parseCount, readInfoPanel, extractTitle, buildImageVariants, parseMalDate } from "../parseHelpers.js";

/**
 * Reads a `<span class="dark_text">Label:</span>` that is NOT wrapped in a
 * `.spaceit_pad`/`.spaceit` div — confirmed on a live person page: "Family
 * name:" and "Website:" are bare sibling spans between other fields'
 * wrapper divs (unlike "Given name:"/"Birthday:"/etc, which ARE wrapped),
 * so `readInfoPanel` (which only looks inside those wrapper classes) never
 * finds them. Walks raw sibling nodes after the label span, collecting
 * text/<a> content until hitting the next non-<a> element (typically the
 * following field's wrapper <div>).
 */
function bareSpanValue($, label, { wantHref = false } = {}) {
  const span = $("span.dark_text")
    .filter((_, el) => {
      const t = $(el).text().replace(/:\s*$/, "").trim();
      if (t !== label) return false;
      return !$(el).parent().is(".spaceit_pad, .spaceit");
    })
    .first();
  if (!span.length) return null;

  let href = null;
  const parts = [];
  let node = span.get(0).next;
  while (node) {
    if (node.type === "tag") {
      if (node.name === "a") {
        if (!href) href = $(node).attr("href");
        parts.push($(node).text());
        node = node.next;
        continue;
      }
      break;
    }
    if (node.type === "text") parts.push(node.data);
    node = node.next;
  }
  if (wantHref) return href || null;
  const text = parts.join("").trim();
  return text || null;
}

/**
 * Voice Acting Roles / Anime Staff Positions / Published Manga tables —
 * all confirmed against live pages (voice + staff on Nao Touyama: 399 +
 * 61 rows; published manga on Makoto Shinkai: same row shape as staff,
 * just under `table.js-table-people-manga` and linking to `/manga/`
 * instead of `/anime/`). They share poster+title columns but differ after:
 *   Voice table:  td[0]=anime poster, td[1]=anime title+status+type/season,
 *                 td[2]=character link + role (2nd .spaceit_pad > small),
 *                 td[3]=character poster.
 *   Staff/manga:  td[0]=work poster, td[1]=work title+status+type/season
 *                 AND the position text (2nd .spaceit_pad > small, e.g.
 *                 "Director, Script, Storyboard..." or "Story"),
 *                 td[2]=score/members (not used).
 */
function parseWorkRoleTable($, tableSelector, kind) {
  const table = $(tableSelector).first();
  if (!table.length) return [];

  const out = [];
  table.find("tr").each((_, tr) => {
    const $tr = $(tr);
    const tds = $tr.find("td");
    if (tds.length < 2) return;

    const workLink = tds.eq(1).find("a.js-people-title, a").first();
    const workHref = workLink.attr("href");
    if (!workHref) return;
    const workThumb = tds.eq(0).find("img").first().attr("data-src");
    const isManga = workHref.includes("/manga/");

    const work = {
      mal_id: idFromHref(workHref),
      url: workHref.startsWith("http") ? workHref : `https://myanimelist.net${workHref}`,
      images: buildImageVariants(workThumb),
      title: workLink.text().trim(),
    };

    if (kind === "voice") {
      const roleTd = tds.eq(2);
      const charLink = roleTd.find('a[href*="/character/"]').first();
      const role = roleTd.find(".spaceit_pad").eq(1).text().replace(/&nbsp;|\u00a0/g, "").trim() || null;
      const charThumb = tds.eq(3).find("img").first().attr("data-src");
      out.push({
        role,
        anime: work,
        character: charLink.length
          ? {
              mal_id: idFromHref(charLink.attr("href")),
              url: charLink.attr("href").startsWith("http")
                ? charLink.attr("href")
                : `https://myanimelist.net${charLink.attr("href")}`,
              images: buildImageVariants(charThumb),
              name: charLink.text().trim(),
            }
          : null,
      });
    } else {
      const position = tds.eq(1).find(".spaceit_pad").eq(1).find("small").first().text().trim() || null;
      out.push({ position, [isManga ? "manga" : "anime"]: work });
    }
  });
  return out;
}

export function parsePersonFull(html, id) {
  const $ = cheerio.load(html);

  const rawName = extractTitle($) || $("h2.normal_header").first().text().trim() || null;
  const name = rawName;

  // Main portrait: `og:image` — confirmed more reliable than the lazy-loaded
  // <img> tag, same finding as on character pages.
  const ogImage = $('meta[property="og:image"]').attr("content");
  const image =
    ogImage ||
    $('img[itemprop="image"]').first().attr("data-src") ||
    $('img[itemprop="image"]').first().attr("src") ||
    null;

  const info = readInfoPanel($, "#content");

  // Same fix as the character parser: "Member Favorites: 16,292" is a
  // `.spaceit_pad`-wrapped label, but the *number* is a sibling text node
  // outside the `<span class="dark_text">`, so scoping the :contains()
  // match to the span-with-no-children only ever captures the label text
  // with no digits. Search the whole body text instead.
  const favoritesMatch = $("body").text().match(/Member Favorites:\s*([\d,]+)/);
  const favorites = favoritesMatch ? parseCount(favoritesMatch[1]) : null;

  const familyName = bareSpanValue($, "Family name");
  const websiteUrl = bareSpanValue($, "Website", { wantHref: true });

  const alternateNamesStr = info["Alternate names"];
  const alternateNames = alternateNamesStr
    ? alternateNamesStr.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  // "About": the free-text block MAL labels "More:" — class name has MAL's
  // own typo ("informantion"), kept as-is since that's the real markup.
  const aboutNode = $(".people-informantion-more").first();
  let about = null;
  if (aboutNode.length) {
    const clone = aboutNode.clone();
    clone.find("br").replaceWith("\n");
    about = clone.text().replace(/[ \t]*\n[ \t]*/g, "\n").trim() || null;
  }

  const voiceActingRoles = parseWorkRoleTable($, "table.js-table-people-character", "voice");
  const animeStaffPositions = parseWorkRoleTable($, "table.js-table-people-staff", "staff");
  const publishedManga = parseWorkRoleTable($, "table.js-table-people-manga", "staff");

  // "Mar  11, 1992" -> ISO datetime, matching how Jikan formats other MAL
  // dates (aired/published/etc) rather than leaving it as a raw string.
  const birthdayParsed = info["Birthday"] ? parseMalDate(info["Birthday"]) : null;
  const birthday =
    birthdayParsed && birthdayParsed.year
      ? `${birthdayParsed.year}-${String(birthdayParsed.month || 1).padStart(2, "0")}-${String(
          birthdayParsed.day || 1
        ).padStart(2, "0")}T00:00:00+00:00`
      : null;

  return {
    mal_id: Number(id),
    url: `https://myanimelist.net/people/${id}`,
    website_url: websiteUrl,
    images: image ? { jpg: { image_url: image } } : null,
    name,
    given_name: info["Given name"] || null,
    family_name: familyName,
    alternate_names: alternateNames,
    birthday,
    favorites,
    about,
    // Field names match Jikan's actual PersonResource output (confirmed by
    // analogy with CharacterResource::toArray(), which renames the same
    // way: animeography->anime, mangaography->manga, voice_actors->voices).
    // The Person model's internal/DB attribute names — voice_acting_roles,
    // anime_staff_positions, published_manga — are NOT the API field names.
    voices: voiceActingRoles,
    anime: animeStaffPositions,
    manga: publishedManga,
    _scraped: true,
    _scraped_at: new Date().toISOString(),
    _note:
      "name/given_name/family_name/alternate_names/birthday/website_url/favorites/about/voices/anime " +
      "(staff positions)/manga (published manga) all verified against live pages.",
  };
}
