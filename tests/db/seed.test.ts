import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { freshDb, type Db } from "./helpers";

let db: Db;
afterAll(async () => db?.close());

it("loads the demo seed on top of the migration", async () => {
  db = await freshDb();
  await db.admin.query(readFileSync(join(__dirname, "..", "..", "supabase", "seed.sql"), "utf8"));
  const { rows } = await db.admin.query(
    `select (select count(*)::int from public.leads) as leads, (select count(*)::int from public.templates) as templates`,
  );
  expect(rows[0]).toEqual({ leads: 10, templates: 2 });
});
