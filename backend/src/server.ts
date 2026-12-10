import "dotenv/config";
import pino from "pino";
import { createApp } from "./app.js";
import { loadEnv } from "./env.js";

const env = loadEnv();
const logger = pino({
  level: env.NODE_ENV === "development" ? "debug" : "info",
});

createApp(env, { logger }).listen(env.PORT, () => {
  logger.info({ port: env.PORT }, "Mainrely API listening");
});
