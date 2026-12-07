// Starts a throwaway Postgres for the database tests and stops it afterwards.
// Set TEST_DATABASE_URL to use an existing server instead (its user must be able to CREATE DATABASE).
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

const PORT = 54329;

function pgBin(): string {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const r = spawnSync("pg_config", ["--bindir"], { encoding: "utf8" });
  if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  for (const v of ["17", "16", "15"]) {
    const p = `/usr/lib/postgresql/${v}/bin`;
    if (existsSync(p)) return p;
  }
  throw new Error("Postgres not found. Install it (brew install postgresql@16) or set PG_BIN or TEST_DATABASE_URL.");
}

// Postgres refuses to run as root, so in a root container run it as the postgres user.
function run(cmd: string, args: string[]) {
  const asRoot = typeof process.getuid === "function" && process.getuid() === 0;
  if (asRoot) execFileSync("runuser", ["-u", "postgres", "--", cmd, ...args], { stdio: "pipe" });
  else execFileSync(cmd, args, { stdio: "pipe" });
}

let dataDir = "";

export async function setup(project: TestProject) {
  if (process.env.TEST_DATABASE_URL) {
    project.provide("pg", { connectionString: process.env.TEST_DATABASE_URL });
    return;
  }
  const bin = pgBin();
  dataDir = mkdtempSync(join(tmpdir(), "acf-pg-"));
  chmodSync(dataDir, 0o777);
  const asRoot = typeof process.getuid === "function" && process.getuid() === 0;
  if (asRoot) execFileSync("chown", ["postgres", dataDir]);
  run(join(bin, "initdb"), ["-D", join(dataDir, "data"), "-U", "postgres", "--auth=trust", "-E", "UTF8"]);
  run(join(bin, "pg_ctl"), [
    "-D", join(dataDir, "data"), "-w", "-l", join(dataDir, "log"),
    "-o", `-p ${PORT} -k ${dataDir} -c listen_addresses=''`, "start",
  ]);
  project.provide("pg", { host: dataDir, port: PORT, user: "postgres", database: "postgres" });
}

export async function teardown() {
  if (!dataDir) return;
  try {
    run(join(pgBin(), "pg_ctl"), ["-D", join(dataDir, "data"), "-m", "fast", "stop"]);
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
}

declare module "vitest" {
  export interface ProvidedContext {
    pg: { connectionString?: string; host?: string; port?: number; user?: string; database?: string };
  }
}
