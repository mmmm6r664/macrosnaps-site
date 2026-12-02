// Seeds the Photography Guides into kb_articles so they appear on /staff/knowledge.
// Each guide is one markdown file in scripts/photography-guides/, starting with "# Title".
// Re-running is safe: existing guides (matched by title + category) are updated, not duplicated.
//
// Run once against production (replace the URL with the production DATABASE_URL):
//   DATABASE_URL="postgres://..." node scripts/seed-photography-guides.mjs

import postgres from "postgres";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
if (!DB_URL) {
  console.error("Set DATABASE_URL to the production database URL first.");
  process.exit(1);
}

const CATEGORY = "Photography Guides";
const dir = join(dirname(fileURLToPath(import.meta.url)), "photography-guides");
const files = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();

const sql = postgres(DB_URL, {
  ssl: /localhost|127\.0\.0\.1/.test(DB_URL) ? false : "require",
  max: 1,
  prepare: false,
});

try {
  for (const [i, file] of files.entries()) {
    const text = readFileSync(join(dir, file), "utf8").replace(/\r\n/g, "\n");
    const head = text.match(/^# (.+)\n/);
    if (!head) throw new Error(`${file}: the first line must be "# Title"`);
    const title = head[1].trim();
    const body = text.slice(head[0].length).trim();
    const sort = (i + 1) * 10;

    const [existing] = await sql`
      select id from kb_articles where title = ${title} and category = ${CATEGORY} limit 1`;
    if (existing) {
      await sql`
        update kb_articles
        set body = ${body}, published = true, sort = ${sort}, updated_at = now()
        where id = ${existing.id}`;
      console.log(`updated: ${title}`);
    } else {
      await sql`
        insert into kb_articles (title, body, category, published, sort)
        values (${title}, ${body}, ${CATEGORY}, true, ${sort})`;
      console.log(`inserted: ${title}`);
    }
  }
  console.log(`Done. ${files.length} guide(s) processed.`);
} finally {
  await sql.end();
}
