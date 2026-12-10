import { loadEnvLocal } from "./load-env";

loadEnvLocal();

export type E2eEnv = {
  mollieApiKey: string;
  modEmail: string;
  modPassword: string;
  adminUser: string;
  adminPassword: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  baseUrl: string;
};

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(name);
  }
  return value;
};

const MOLLIE_ACCOUNT_ID_PATTERN = /^[a-z][a-z0-9_]{0,40}$/;

const mollieAccountTestKeys = (): { id: string; apiKey: string }[] =>
  Object.entries(process.env).flatMap(([name, raw]) => {
    if (!name.startsWith("MOLLIE_API_KEY_")) return [];
    const apiKey = raw?.trim() ?? "";
    if (!apiKey.startsWith("test_")) return [];
    const id = name.slice("MOLLIE_API_KEY_".length).toLowerCase();
    if (!MOLLIE_ACCOUNT_ID_PATTERN.test(id)) return [];
    return [{ id, apiKey }];
  });

export const resolveE2eMollieApiKey = (
  accountId: string | null | undefined,
): string => {
  const named = accountId
    ? mollieAccountTestKeys().find((entry) => entry.id === accountId)
    : undefined;
  if (named) return named.apiKey;

  const legacy = process.env.MOLLIE_API_KEY?.trim() ?? "";
  if (legacy.startsWith("test_")) return legacy;

  const fallback = mollieAccountTestKeys()[0];
  if (fallback) return fallback.apiKey;

  throw new Error("No Mollie test API key is configured");
};

export const missingE2eEnv = (): string[] => {
  const missing: string[] = [];
  const mollieKey = process.env.MOLLIE_API_KEY?.trim() ?? "";
  const namedTestKeys = mollieAccountTestKeys();
  if (!mollieKey && namedTestKeys.length === 0) {
    missing.push("MOLLIE_API_KEY or MOLLIE_API_KEY_<ACCOUNT>");
  } else if (mollieKey && !mollieKey.startsWith("test_")) {
    missing.push("MOLLIE_API_KEY (must start with test_)");
  }

  for (const name of [
    "E2E_MOD_EMAIL",
    "E2E_MOD_PASSWORD",
    "E2E_ADMIN_USER",
    "E2E_ADMIN_PASSWORD",
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
  ]) {
    if (!process.env[name]?.trim()) missing.push(name);
  }

  return missing;
};

export const getE2eEnv = (): E2eEnv => {
  const missing = missingE2eEnv();
  if (missing.length > 0) {
    throw new Error(
      `Payment e2e is missing required environment variables:\n- ${missing.join("\n- ")}`
    );
  }

  return {
    mollieApiKey: resolveE2eMollieApiKey(null),
    modEmail: required("E2E_MOD_EMAIL"),
    modPassword: required("E2E_MOD_PASSWORD"),
    adminUser: required("E2E_ADMIN_USER"),
    adminPassword: required("E2E_ADMIN_PASSWORD"),
    supabaseUrl: required("NEXT_PUBLIC_SUPABASE_URL"),
    supabaseServiceRoleKey: required("SUPABASE_SERVICE_ROLE_KEY"),
    baseUrl: process.env.E2E_BASE_URL?.trim() || "http://localhost:3000",
  };
};
