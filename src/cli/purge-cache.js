import { purgeAll, purgeExpired, purgeByPrefix, cacheCount } from "../db.js";

const mode = process.argv[2] || "expired";

if (mode === "all") {
  const n = purgeAll();
  console.log(`Purged ALL ${n} cache entries.`);
} else if (mode === "expired") {
  const n = purgeExpired();
  console.log(`Purged ${n} expired cache entries. ${cacheCount()} remain.`);
} else {
  // Treat any other argument as a path prefix, e.g. `npm run purge-cache /anime`
  const n = purgeByPrefix(mode);
  console.log(`Purged ${n} cache entries matching prefix "${mode}".`);
}
