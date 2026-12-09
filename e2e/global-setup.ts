import { getE2eEnv, missingE2eEnv } from "./helpers/env";
import { loadEnvLocal } from "./helpers/load-env";

const globalSetup = () => {
  loadEnvLocal();
  const missing = missingE2eEnv();
  if (missing.length > 0) {
    throw new Error(
      [
        "Payment e2e cannot start until these environment variables are set:",
        ...missing.map((name) => `  - ${name}`),
        "",
        "MOLLIE_API_KEY must be a test-mode key (test_...).",
        "E2E_MOD_* is a platform moderator. E2E_ADMIN_* is a pair from ADMIN_USERS.",
      ].join("\n")
    );
  }

  getE2eEnv();
};

export default globalSetup;
