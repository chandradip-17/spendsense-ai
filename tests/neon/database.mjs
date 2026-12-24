import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);

/**
 * What Neon Auth and the Data API set up on a real branch. As on Neon,
 * "authenticated" may run auth.uid() but has no access to the auth schema.
 */
const NEON = `
  create role anonymous; create role authenticated;
  create schema auth; create schema neon_auth;
  create table neon_auth."user" (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select case when claims ->> 'sub' ~ '^[0-9a-f-]{36}$' then (claims ->> 'sub')::uuid end
    from (select nullif(current_setting('request.jwt.claims', true), '')::jsonb as claims) c $$;
`;

/** A Postgres in this process with every migration applied. */
export async function createDatabase() {
  const db = new PGlite();
  await db.exec(NEON);
  for (const file of readdirSync(MIGRATIONS).sort()) await db.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
  return db;
}
