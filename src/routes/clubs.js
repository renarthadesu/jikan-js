import { Router } from "express";
import { notImplemented } from "../scrape/scrapeProxy.js";

const router = Router();
for (const path of ["/clubs", "/clubs/:id", "/clubs/:id/members", "/clubs/:id/staff", "/clubs/:id/relations"]) {
  router.get(path, notImplemented(path));
}
export default router;
