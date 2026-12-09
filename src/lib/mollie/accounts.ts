const SECRET_PREFIX = "MOLLIE_API_KEY_";
const LABEL_PREFIX = "MOLLIE_ACCOUNT_LABEL_";

export const MOLLIE_ACCOUNT_ID_PATTERN = /^[a-z][a-z0-9_]{0,40}$/;

export type MollieAccountOption = {
  id: string;
  label: string;
};

const accountIdFromEnvName = (name: string): string | null => {
  if (!name.startsWith(SECRET_PREFIX)) return null;
  const suffix = name.slice(SECRET_PREFIX.length);
  if (!suffix || suffix !== suffix.toUpperCase()) return null;
  const id = suffix.toLowerCase();
  if (!MOLLIE_ACCOUNT_ID_PATTERN.test(id)) return null;
  return id;
};

export const isMollieAccountId = (value: string): boolean =>
  MOLLIE_ACCOUNT_ID_PATTERN.test(value);

export const listMollieAccountOptions = (): MollieAccountOption[] => {
  const ids = [
    ...new Set(
      Object.keys(process.env)
        .map(accountIdFromEnvName)
        .filter((id): id is string => id !== null)
    ),
  ].sort();

  return ids.flatMap((id) => {
    const suffix = id.toUpperCase();
    const hasKey = Boolean(process.env[`${SECRET_PREFIX}${suffix}`]?.trim());
    const label = process.env[`${LABEL_PREFIX}${suffix}`]?.trim();
    if (!hasKey || !label) return [];
    return [{ id, label }];
  });
};

export const resolveMollieApiKey = (accountId: string | null): string => {
  if (accountId === null) {
    const apiKey = process.env.MOLLIE_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("MOLLIE_API_KEY is required");
    }
    return apiKey;
  }

  if (!isMollieAccountId(accountId)) {
    throw new Error(`Mollie account ${accountId} is not configured`);
  }

  const apiKey = process.env[`MOLLIE_API_KEY_${accountId.toUpperCase()}`]?.trim();
  if (!apiKey) {
    throw new Error(`Mollie account ${accountId} is not configured`);
  }
  return apiKey;
};

export const resolvePlanMollieAccountId = (
  accountId: string | null | undefined,
  mode: "create" | "update"
): string | null => {
  const options = listMollieAccountOptions();
  if (options.length === 0) return null;

  const normalized = accountId?.trim() ? accountId.trim() : null;
  if (normalized === null) {
    if (mode === "create") {
      throw new Error("Choose a bank destination");
    }
    return null;
  }

  if (!options.some((option) => option.id === normalized)) {
    throw new Error("Unknown bank destination");
  }
  return normalized;
};
