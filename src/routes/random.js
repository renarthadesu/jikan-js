import { Router } from "express";
import { notImplemented } from "../scrape/scrapeProxy.js";

const router = Router();

// NOTE: unlike /anime/{id}, MAL doesn't have a well-known public
// "give me a random title" page to scrape (Jikan implemented this itself
// by picking a random valid ID server-side). Doing this properly needs a
// known ID range + retrying on 404s, which isn't safe to guess without
// testing against the live site. Left unimplemented rather than shipping
// a scraper that silently returns wrong/broken results.
for (const path of ["/random/anime", "/random/manga", "/random/characters", "/random/people", "/random/users"]) {
  router.get(path, notImplemented(path));
}

export default router;
