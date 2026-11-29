import { Router } from "express";
import { notImplemented } from "../scrape/scrapeProxy.js";

const router = Router();
const paths = [
  "/users", "/users/userbyid/:id", "/users/:username", "/users/:username/full",
  "/users/:username/statistics", "/users/:username/favorites", "/users/:username/userupdates",
  "/users/:username/about", "/users/:username/history", "/users/:username/friends",
  "/users/:username/animelist", "/users/:username/animelist/:status",
  "/users/:username/mangalist", "/users/:username/mangalist/:status",
];
for (const path of paths) router.get(path, notImplemented(path));
export default router;
