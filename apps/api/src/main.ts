import "reflect-metadata";
import { createApp } from "./app.js";
import { createStorages } from "./storage/create-storages.js";
import { createAuth } from "./auth/auth.js";
import { isPgliteUrl, parseEnv, type Env } from "./config/env.js";
import { openDatabase } from "./db/database.js";
import { acquireInstanceLock, AnotherInstanceError, type InstanceLock } from "./db/instance-lock.js";

/** Dentro del contenedor la API escucha en todas las interfaces; Caddy es la única puerta pública. */
const LISTEN_HOST = "0.0.0.0";
const MS_PER_SECOND = 1000;

/**
 * Una sola instancia por base de datos (las salas viven en memoria): el candado se toma antes de
 * migrar o escuchar. PGlite es de un solo proceso y no lo necesita.
 */
async function lockInstance(env: Env): Promise<InstanceLock | undefined> {
  if (isPgliteUrl(env.DATABASE_URL)) return undefined;
  try {
    return await acquireInstanceLock(env.DATABASE_URL, {
      waitMs: env.INSTANCE_LOCK_WAIT_SECONDS * MS_PER_SECOND,
      onWaiting: () => console.warn("Otra instancia de la API tiene el candado; esperando a que lo suelte…"),
    });
  } catch (error) {
    if (!(error instanceof AnotherInstanceError)) throw error;
    // Sin traza: el mensaje ya dice qué pasa; Docker reintenta según su política de reinicio.
    console.error(error.message);
    process.exit(1);
  }
}

const env = parseEnv(process.env);
const instanceLock = await lockInstance(env);
const database = await openDatabase(env.DATABASE_URL);
await database.migrate();
const app = await createApp({ env, database, auth: createAuth(env, database.db), storages: createStorages(env), instanceLock });
await app.listen(env.PORT, LISTEN_HOST);
