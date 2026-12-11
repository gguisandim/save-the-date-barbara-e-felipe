import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import nextEnvironment from "@next/env";
import { loadAndValidateQaEnvironment } from "./qa_environment.mjs";

const { loadEnvConfig } = nextEnvironment;

loadAndValidateQaEnvironment();
process.env.NEXT_DIST_DIR ||= ".next-qa-security";

// Prime Next's environment loader against the scripts directory, where no
// dotenv files exist. Subsequent Next calls reuse this cache and never open the
// production .env files in the project root.
loadEnvConfig(dirname(fileURLToPath(import.meta.url)), false);
