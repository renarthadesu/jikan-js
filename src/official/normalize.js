/**
 * The official API's field names differ from Jikan's (e.g. `mean` vs
 * `score`, `num_list_users` vs `members`, `main_picture` vs `images`).
 * These normalizers translate official-API nodes into the same shape our
 * scrapers already produce, so callers get one consistent schema no
 * matter which source endpoint served the data.
 */

function img(pic) {
  if (!pic) return null;
  return { jpg: { image_url: pic.medium || pic.large || null, large_image_url: pic.large || pic.medium || null } };
}

function seasonToMonthDay(season) {
  // Rough calendar season -> representative month, just for a `year` field.
  return { winter: 1, spring: 4, summer: 7, fall: 10 }[season] || null;
}

export function normalizeAnimeNode(n) {
  if (!n) return null;
  const alt = n.alternative_titles || {};
  return {
    mal_id: n.id,
    url: `https://myanimelist.net/anime/${n.id}`,
    images: img(n.main_picture),
    approved: true,
    title: n.title,
    title_english: alt.en || null,
    title_japanese: alt.ja || null,
    title_synonyms: alt.synonyms || [],
    type: n.media_type ? n.media_type.toUpperCase() : null,
    source: n.source || null,
    episodes: n.num_episodes || null,
    status: n.status
      ? { finished_airing: "Finished Airing", currently_airing: "Currently Airing", not_yet_aired: "Not yet aired" }[n.status] || n.status
      : null,
    airing: n.status === "currently_airing",
    aired: {
      from: n.start_date ? `${n.start_date}T00:00:00+00:00` : null,
      to: n.end_date ? `${n.end_date}T00:00:00+00:00` : null,
      string: [n.start_date, n.end_date].filter(Boolean).join(" to ") || null,
    },
    duration: n.average_episode_duration ? `${Math.round(n.average_episode_duration / 60)} min. per ep.` : null,
    duration_minutes: n.average_episode_duration ? Math.round(n.average_episode_duration / 60) : null,
    rating: n.rating || null,
    score: n.mean ?? null,
    scored_by: n.num_scoring_users ?? null,
    rank: n.rank ?? null,
    popularity: n.popularity ?? null,
    members: n.num_list_users ?? null,
    favorites: null, // not exposed by the official API
    synopsis: n.synopsis || null,
    background: n.background || null,
    season: n.start_season?.season || null,
    year: n.start_season?.year || null,
    broadcast: n.broadcast ? { string: `${n.broadcast.day_of_the_week || ""} ${n.broadcast.start_time || ""}`.trim() } : null,
    producers: [], // not exposed by the official API (see studios)
    licensors: [],
    studios: (n.studios || []).map((s) => ({ mal_id: s.id, name: s.name, url: `https://myanimelist.net/anime/producer/${s.id}` })),
    genres: (n.genres || []).map((g) => ({ mal_id: g.id, type: "anime", name: g.name, url: `https://myanimelist.net/anime/genre/${g.id}` })),
    themes: [],
    demographics: [],
    relations: [
      ...(n.related_anime || []).map((r) => ({
        relation: r.relation_type_formatted || r.relation_type,
        entry: [{ mal_id: r.node.id, type: "anime", name: r.node.title, url: `https://myanimelist.net/anime/${r.node.id}` }],
      })),
      ...(n.related_manga || []).map((r) => ({
        relation: r.relation_type_formatted || r.relation_type,
        entry: [{ mal_id: r.node.id, type: "manga", name: r.node.title, url: `https://myanimelist.net/manga/${r.node.id}` }],
      })),
    ],
    _source: "official_api",
    _note: "Fetched from the official MyAnimeList API v2 and normalized to a Jikan-like shape. Some fields (favorites, producers, licensors, themes, demographics) aren't exposed by the official API.",
  };
}

export function normalizeMangaNode(n) {
  if (!n) return null;
  const alt = n.alternative_titles || {};
  return {
    mal_id: n.id,
    url: `https://myanimelist.net/manga/${n.id}`,
    images: img(n.main_picture),
    approved: true,
    title: n.title,
    title_english: alt.en || null,
    title_japanese: alt.ja || null,
    title_synonyms: alt.synonyms || [],
    type: n.media_type ? n.media_type.toUpperCase() : null,
    chapters: n.num_chapters || null,
    volumes: n.num_volumes || null,
    status: n.status
      ? { finished: "Finished", currently_publishing: "Publishing", not_yet_published: "Not yet published" }[n.status] || n.status
      : null,
    publishing: n.status === "currently_publishing",
    published: {
      from: n.start_date ? `${n.start_date}T00:00:00+00:00` : null,
      to: n.end_date ? `${n.end_date}T00:00:00+00:00` : null,
      string: [n.start_date, n.end_date].filter(Boolean).join(" to ") || null,
    },
    score: n.mean ?? null,
    scored_by: n.num_scoring_users ?? null,
    rank: n.rank ?? null,
    popularity: n.popularity ?? null,
    members: n.num_list_users ?? null,
    favorites: null,
    synopsis: n.synopsis || null,
    background: n.background || null,
    authors: (n.authors || []).map((a) => ({
      mal_id: a.node?.id,
      name: [a.node?.first_name, a.node?.last_name].filter(Boolean).join(" "),
      role: a.role || null,
      url: a.node?.id ? `https://myanimelist.net/people/${a.node.id}` : null,
    })),
    serializations: (n.serialization || []).map((s) => ({
      mal_id: s.node?.id,
      name: s.node?.name,
      url: s.node?.id ? `https://myanimelist.net/manga/magazine/${s.node.id}` : null,
    })),
    genres: (n.genres || []).map((g) => ({ mal_id: g.id, type: "manga", name: g.name, url: `https://myanimelist.net/manga/genre/${g.id}` })),
    themes: [],
    demographics: [],
    _source: "official_api",
    _note: "Fetched from the official MyAnimeList API v2 and normalized to a Jikan-like shape. Some fields (favorites, themes, demographics) aren't exposed by the official API.",
  };
}

/** Search/ranking/season list responses wrap each item as { node, ranking? }. */
export function normalizeAnimeListItem(item) {
  const base = normalizeAnimeNode(item.node);
  if (item.ranking) base.rank = item.ranking.rank;
  return base;
}

export function normalizeMangaListItem(item) {
  const base = normalizeMangaNode(item.node);
  if (item.ranking) base.rank = item.ranking.rank;
  return base;
}

export { seasonToMonthDay };
