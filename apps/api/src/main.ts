import "reflect-metadata";
import { createApp } from "./app.js";
import { createStorages } from "./storage/create-storages.js";
import { createAuth } from "./auth/auth.js";
import { parseEnv } from "./config/env.js";
import { openDatabase } from "./db/database.js";

/** Dentro del contenedor la API escucha en todas las interfaces; Caddy es la única puerta pública. */
const LISTEN_HOST = "0.0.0.0";

const env = parseEnv(process.env);
const database = await openDatabase(env.DATABASE_URL);
await database.migrate();
const app = await createApp({ env, database, auth: createAuth(env, database.db), storages: createStorages(env) });
await app.listen(env.PORT, LISTEN_HOST);
