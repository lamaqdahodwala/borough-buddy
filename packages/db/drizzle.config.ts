import "dotenv/config";
import { defineConfig } from "drizzle-kit";

const url = process.env.MIGRATIONS_DATABASE_URL;

if (!url) {
  throw new Error("MIGRATIONS_DATABASE_URL is required");
}

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url },
  strict: true,
});
