import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { fileURLToPath } from "node:url";
import { isPgliteUrl, pgliteDataDir } from "../config/env.js";
import * as schema from "./schema/index.js";

export type Schema = typeof schema;
export type Database = PgDatabase<PgQueryResultHKT, Schema>;

export interface DatabaseHandle {
  db: Database;
  /** Aplica las migraciones pendientes; seguro con varias réplicas arrancando a la vez. */
  migrate(): Promise<void>;
  close(): Promise<void>;
}

/** La carpeta `drizzle/` vive junto a `src/` y `dist/`: misma ruta relativa desde ambos. */
const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** Clave fija del candado consultivo de migraciones (cualquier bigint, solo debe ser estable). */
const MIGRATION_LOCK_KEY = 7_406_131_020_241_209n;

const POOL_SIZE = 10;

export async function openDatabase(url: string): Promise<DatabaseHandle> {
  return isPgliteUrl(url) ? openPglite(url) : openPostgres(url);
}

function openPostgres(url: string): DatabaseHandle {
  const client = postgres(url, { max: POOL_SIZE, onnotice: () => {} });
  const db = drizzlePostgres(client, { schema }) as unknown as Database;
  return {
    db,
    async migrate() {
      // Conexión propia y única: el candado consultivo es por sesión de Postgres.
      const lockClient = postgres(url, { max: 1, onnotice: () => {} });
      try {
        await lockClient`select pg_advisory_lock(${MIGRATION_LOCK_KEY.toString()}::bigint)`;
        await migratePostgres(drizzlePostgres(lockClient), { migrationsFolder: MIGRATIONS_FOLDER });
        await lockClient`select pg_advisory_unlock(${MIGRATION_LOCK_KEY.toString()}::bigint)`;
      } finally {
        await lockClient.end();
      }
    },
    close: () => client.end(),
  };
}

async function openPglite(url: string): Promise<DatabaseHandle> {
  // Imports dinámicos: PGlite es dependencia de desarrollo y no viaja en la imagen de producción.
  const [{ PGlite }, { drizzle: drizzlePglite }, { migrate: migratePglite }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  const client = new PGlite(pgliteDataDir(url));
  const db = drizzlePglite(client, { schema });
  return {
    db: db as unknown as Database,
    // PGlite es de un solo proceso: no hay réplicas con las que competir.
    migrate: () => migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER }),
    close: () => client.close(),
  };
}
