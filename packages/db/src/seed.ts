import "dotenv/config";
import { Pool } from "pg";
import { v7 } from "uuid";

const migrationUrl = process.env.MIGRATIONS_DATABASE_URL;
if (!migrationUrl) throw new Error("MIGRATIONS_DATABASE_URL is required");
const pool = new Pool({ connectionString: migrationUrl });

const ntaCode = process.env.PILOT_NTA_CODE ?? "MN0303";
const name = process.env.PILOT_AREA_NAME ?? "East Village";

try {
  await pool.query(
    "insert into pilot_areas (id, nta_code, name) values ($1, $2, $3) on conflict (nta_code) do update set name = excluded.name",
    [v7(), ntaCode, name],
  );
  console.info("Pilot area " + name + " (" + ntaCode + ") is ready.");
  console.info(
    "No residents, buildings, venues, or events are fabricated by this seed.",
  );
  console.info(
    "Use the operator script to add a real pilot building and invite code.",
  );
} finally {
  await pool.end();
}
