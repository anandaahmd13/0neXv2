import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { loadEnv } from "@gateway/config";
import { createDatabase } from "@gateway/db";
import { AnthropicAdapter, OpenAiAdapter } from "@gateway/provider-adapters";
import { syncModels } from "./jobs/model-sync.job.js";
import { rollupUsage } from "./jobs/rollup.job.js";
import { sweepReservations } from "./jobs/reservation-sweeper.job.js";

const env = loadEnv();
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const { db, client } = createDatabase(env.DATABASE_URL);
const queue = new Queue("gateway-maintenance", { connection });
const adapters = {
  ...(env.OPENAI_API_KEY && { openai: new OpenAiAdapter(env.OPENAI_API_KEY, env.OPENAI_BASE_URL) }),
  ...(env.ANTHROPIC_API_KEY && { anthropic: new AnthropicAdapter(env.ANTHROPIC_API_KEY, env.ANTHROPIC_BASE_URL) }),
};

await queue.upsertJobScheduler("models-hourly", { every: 60 * 60_000 }, { name: "model-sync" });
await queue.upsertJobScheduler("rollup-five-minutes", { every: 5 * 60_000 }, { name: "rollup" });
await queue.upsertJobScheduler("reservation-sweeper", { every: 60_000 }, { name: "reservation-sweeper" });

const worker = new Worker("gateway-maintenance", async (job) => {
  if (job.name === "model-sync") return syncModels(db, adapters);
  if (job.name === "rollup") return rollupUsage(db);
  if (job.name === "reservation-sweeper") return sweepReservations(db);
  throw new Error(`Unknown job: ${job.name}`);
}, { connection, concurrency: 2 });

const shutdown = async () => {
  await worker.close(); await queue.close(); await connection.quit(); await client.end();
};
process.once("SIGTERM", () => void shutdown());
process.once("SIGINT", () => void shutdown());
