import "reflect-metadata";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";

/** Dentro del contenedor la API escucha en todas las interfaces; Caddy es la única puerta pública. */
const LISTEN_HOST = "0.0.0.0";

const env = parseEnv(process.env);
const app = await createApp(env);
await app.listen(env.PORT, LISTEN_HOST);
