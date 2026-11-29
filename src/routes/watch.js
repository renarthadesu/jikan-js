import { Router } from "express";
import { notImplemented } from "../scrape/scrapeProxy.js";

const router = Router();
for (const path of ["/watch/episodes", "/watch/episodes/popular", "/watch/promos", "/watch/promos/popular"]) {
  router.get(path, notImplemented(path));
}
export default router;
