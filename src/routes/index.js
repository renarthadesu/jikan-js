import { Router } from "express";
import animeRoutes from "./anime.js";
import mangaRoutes from "./manga.js";
import characterRoutes from "./characters.js";
import peopleRoutes from "./people.js";
import clubRoutes from "./clubs.js";
import miscRoutes from "./misc.js";
import randomRoutes from "./random.js";
import recommendationsReviewsRoutes from "./recommendationsReviews.js";
import schedulesSeasonsRoutes from "./schedulesSeasons.js";
import topRoutes from "./top.js";
import usersRoutes from "./users.js";
import watchRoutes from "./watch.js";
import { notImplemented } from "../scrape/scrapeProxy.js";

const router = Router();

router.use(animeRoutes);
router.use(mangaRoutes);
router.use(characterRoutes);
router.use(peopleRoutes);
router.use(clubRoutes);
router.use(miscRoutes);
router.use(randomRoutes);
router.use(recommendationsReviewsRoutes);
router.use(schedulesSeasonsRoutes);
router.use(topRoutes);
router.use(usersRoutes);
router.use(watchRoutes);

// Anything not explicitly wired above (unlike proxy mode, we can't safely
// mirror unknown paths — there's no upstream JSON to fall back to).
router.get("/*splat", notImplemented("unknown route"));

export default router;
