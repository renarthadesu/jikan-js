// Field sets requested from the official API. "full" mirrors what Jikan's
// /full endpoints return; "list" is lighter, for search/ranking/season
// listings where dozens of items come back at once.
export const ANIME_FIELDS_FULL = [
  "id", "title", "main_picture", "alternative_titles", "start_date", "end_date",
  "synopsis", "mean", "rank", "popularity", "num_list_users", "num_scoring_users",
  "nsfw", "media_type", "status", "genres", "num_episodes", "start_season",
  "broadcast", "source", "average_episode_duration", "rating", "background",
  "related_anime", "related_manga", "studios",
].join(",");

export const ANIME_FIELDS_LIST = [
  "id", "title", "main_picture", "alternative_titles", "media_type", "mean",
  "num_episodes", "status", "genres", "start_season",
].join(",");

export const MANGA_FIELDS_FULL = [
  "id", "title", "main_picture", "alternative_titles", "start_date", "end_date",
  "synopsis", "mean", "rank", "popularity", "num_list_users", "num_scoring_users",
  "nsfw", "media_type", "status", "genres", "num_volumes", "num_chapters",
  "authors{first_name,last_name}", "background", "related_anime", "related_manga",
  "serialization",
].join(",");

export const MANGA_FIELDS_LIST = [
  "id", "title", "main_picture", "alternative_titles", "media_type", "mean",
  "num_volumes", "num_chapters", "status", "genres",
].join(",");
