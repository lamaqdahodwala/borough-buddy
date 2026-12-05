import "dotenv/config";
import PgBoss from "pg-boss";
import { closePools } from "@boroughbuddy/db";
import { planEnabledBuildings, runLifecycleJobs } from "./coordinator.js";

const connectionString = process.env.WORKER_DATABASE_URL;
if (!connectionString) throw new Error("WORKER_DATABASE_URL is required");

const boss = new PgBoss({
  connectionString,
  schema: "pgboss",
  max: 10,
  retryLimit: 3,
  retryDelay: 10,
  retryBackoff: true,
});

boss.on("error", (error) => {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "worker_error";
  console.error("Background worker error " + code);
});

await boss.start();
await boss.createQueue("agent.plan", {
  retryLimit: 3,
  retryDelay: 60,
  retryBackoff: true,
});
await boss.createQueue("event.lifecycle", {
  retryLimit: 3,
  retryDelay: 15,
  retryBackoff: true,
});

await boss.schedule(
  "agent.plan",
  "0 18 * * 0",
  {},
  { tz: "America/New_York", singletonKey: "weekly-neighborhood-plan" },
);
await boss.schedule(
  "event.lifecycle",
  "*/5 * * * *",
  {},
  { tz: "UTC", singletonKey: "event-lifecycle-sweep" },
);

await boss.work("agent.plan", { batchSize: 1 }, async (jobs) => {
  if (jobs.length === 0) return;
  await planEnabledBuildings();
});
await boss.work("event.lifecycle", { batchSize: 1 }, async (jobs) => {
  if (jobs.length === 0) return;
  await runLifecycleJobs();
});

console.info("Borough Buddy background worker started.");

const shutdown = async () => {
  await boss.stop({ graceful: true, timeout: 10_000 });
  await closePools();
};
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
