import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { inject } from "vitest";

const root = join(__dirname, "..", "..");

export type Db = {
  admin: pg.Client; // superuser, like the Supabase SQL editor
  name: string;
  close: () => Promise<void>;
};

function baseConfig(database?: string): pg.ClientConfig {
  const cfg = inject("pg");
  if (cfg.connectionString) {
    const url = new URL(cfg.connectionString);
    if (database) url.pathname = `/${database}`;
    return { connectionString: url.toString() };
  }
  return { host: cfg.host, port: cfg.port, user: cfg.user, database: database ?? cfg.database };
}

// A brand-new database with the Supabase stand-in, every migration, and the test users.
export async function freshDb(): Promise<Db> {
  const name = `t_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const boot = new pg.Client(baseConfig());
  await boot.connect();
  await boot.query(`create database ${name}`);
  await boot.end();

  const admin = new pg.Client(baseConfig(name));
  await admin.connect();
  await admin.query(readFileSync(join(__dirname, "supabase-shim.sql"), "utf8"));
  const migDir = join(root, "supabase", "migrations");
  for (const f of readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort()) {
    await admin.query(readFileSync(join(migDir, f), "utf8"));
  }
  return {
    admin,
    name,
    close: async () => {
      await admin.end();
      const c = new pg.Client(baseConfig());
      await c.connect();
      await c.query(`drop database if exists ${name} with (force)`);
      await c.end();
    },
  };
}

export async function addUser(db: Db, email: string, role: "caller" | "leadership" = "caller") {
  const { rows } = await db.admin.query(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  const id: string = rows[0].id;
  if (role === "leadership") await db.admin.query(`update public.profiles set role = 'leadership' where id = $1`, [id]);
  return id;
}

export async function addLead(db: Db, firstName: string, status = "new") {
  const { rows } = await db.admin.query(
    `insert into public.leads (first_name, last_name, company, phone, email, status)
     values ($1, 'Demo', 'Demo Co', '555-0100', 'demo@example.test', $2) returning id`,
    [firstName, status],
  );
  return Number(rows[0].id);
}

// Runs fn as a signed-in Supabase user (role "authenticated" with their JWT sub),
// or as an anonymous visitor when userId is null. Rolls back on error and rethrows.
export async function as<T>(db: Db, userId: string | null, fn: (q: pg.Client["query"]) => Promise<T>): Promise<T> {
  const c = db.admin;
  await c.query("begin");
  try {
    await c.query(`set local role ${userId ? "authenticated" : "anon"}`);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [
      userId ? JSON.stringify({ sub: userId, role: "authenticated" }) : "",
    ]);
    const result = await fn(c.query.bind(c) as pg.Client["query"]);
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
