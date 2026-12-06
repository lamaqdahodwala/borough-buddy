import "dotenv/config";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema/index.js";

export const apiPool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 12,
  application_name: "borough-buddy-api",
});
export const authPool = new Pool({
  connectionString: process.env.AUTH_DATABASE_URL ?? process.env.DATABASE_URL,
  max: 6,
  application_name: "borough-buddy-auth",
});
export const workerPool = new Pool({
  connectionString: process.env.WORKER_DATABASE_URL ?? process.env.DATABASE_URL,
  max: 6,
  application_name: "borough-buddy-worker",
});
export const agentPool = new Pool({
  connectionString: process.env.AGENT_DATABASE_URL ?? process.env.DATABASE_URL,
  max: 4,
  application_name: "borough-buddy-agent",
});
export const db = drizzle(apiPool, { schema });
export const authDb = drizzle(authPool, { schema });
export const workerDb = drizzle(workerPool, { schema });
export const agentDb = drizzle(agentPool, { schema });
export { schema };

export async function closePools(): Promise<void> {
  await Promise.all([
    apiPool.end(),
    authPool.end(),
    workerPool.end(),
    agentPool.end(),
  ]);
}
