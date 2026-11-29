import { Router } from "express";
import { notImplemented } from "../scrape/scrapeProxy.js";

const router = Router();
for (const path of [
  "/recommendations/anime", "/recommendations/manga",
  "/reviews/anime", "/reviews/manga",
]) {
  router.get(path, notImplemented(path));
}
export default router;
