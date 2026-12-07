import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { freshDb, type Db } from "./helpers";

const supabaseDir = join(__dirname, "..", "..", "supabase");
let db: Db;
afterAll(async () => db?.close());

it("loads the demo seed on top of the migration", async () => {
  db = await freshDb();
  await db.admin.query(readFileSync(join(supabaseDir, "seed.sql"), "utf8"));
  const { rows } = await db.admin.query(
    `select (select count(*)::int from public.leads) as leads, (select count(*)::int from public.templates) as templates`,
  );
  expect(rows[0]).toEqual({ leads: 10, templates: 2 });
});

it("adds ten fresh video leads with first names that don't repeat the seed", async () => {
  await db.admin.query(readFileSync(join(supabaseDir, "demo-leads-video.sql"), "utf8"));
  const { rows } = await db.admin.query(
    `select count(*)::int as leads,
            count(distinct first_name)::int as names,
            count(*) filter (where status = 'new')::int as fresh
     from public.leads`,
  );
  expect(rows[0]).toEqual({ leads: 20, names: 20, fresh: 19 }); // seed's Gray is do-not-contact
});
