import "dotenv/config";
import { closePools } from "@boroughbuddy/db";
import { requestManualAgentRun } from "./coordinator.js";

const buildingId = process.argv[2];
if (!buildingId) {
  throw new Error("Usage: pnpm agent:run -- <building-uuid>");
}

try {
  await requestManualAgentRun(buildingId);
  console.info("Manual planning run finished.");
} finally {
  await closePools();
}
