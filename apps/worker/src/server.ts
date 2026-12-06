import "dotenv/config";
import { pathToFileURL } from "node:url";
import { PgBoss } from "pg-boss";
import { closePools } from "@boroughbuddy/db";
import { planEnabledBuildings, runLifecycleJobs } from "./coordinator.js";

export async function startWorker() {
  const connectionString = process.env.WORKER_DATABASE_URL;
  if (!connectionString) throw new Error("WORKER_DATABASE_URL is required");

  const boss = new PgBoss({
    connectionString,
    schema: "pgboss",
    max: 10,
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

  await boss.work(
    "agent.plan",
    { batchSize: 1, includeMetadata: true },
    async ([job]) => {
      if (!job) return;
      const data = job.data as { asOf?: unknown } | undefined;
      const testClock =
        process.env.NODE_ENV === "test" && typeof data?.asOf === "string"
          ? new Date(data.asOf)
          : null;
      if (testClock && !Number.isNaN(testClock.getTime())) {
        await planEnabledBuildings(testClock);
        return;
      }
      // Retries use the job's original week but still plan from the current time.
      await planEnabledBuildings(new Date(), job.createdOn);
    },
  );
  await boss.work("event.lifecycle", { batchSize: 1 }, async (jobs) => {
    if (jobs.length === 0) return;
    await runLifecycleJobs();
  });

  console.info("Borough Buddy background worker started.");
  return boss;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const boss = await startWorker();
  const shutdown = async () => {
    await boss.stop({ graceful: true, timeout: 10_000 });
    await closePools();
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}
