import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  listMollieAccountOptions,
  resolveMollieApiKey,
} from "@/lib/mollie/accounts";

const SECRET = "live_secret_value_should_not_leak";
const LEGACY = "live_legacy_key_should_not_leak";

const ENV_KEYS = [
  "MOLLIE_API_KEY",
  "MOLLIE_API_KEY_FIRST",
  "MOLLIE_ACCOUNT_LABEL_FIRST",
  "MOLLIE_API_KEY_SECOND",
  "MOLLIE_ACCOUNT_LABEL_THIRD",
] as const;

const snapshot = new Map<string, string | undefined>();

const rememberEnv = () => {
  for (const key of ENV_KEYS) {
    snapshot.set(key, process.env[key]);
    delete process.env[key];
  }
};

const restoreEnv = () => {
  for (const key of ENV_KEYS) {
    const value = snapshot.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
};

describe("listMollieAccountOptions", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("returns only the public name when the key and the label both exist", () => {
    rememberEnv();
    process.env.MOLLIE_API_KEY = LEGACY;
    process.env.MOLLIE_API_KEY_FIRST = SECRET;
    process.env.MOLLIE_ACCOUNT_LABEL_FIRST = "Account Mollie from community";
    process.env.MOLLIE_API_KEY_SECOND = "test_other_secret";
    process.env.MOLLIE_ACCOUNT_LABEL_THIRD = "Orphan bank";

    const options = listMollieAccountOptions();

    assert.deepEqual(
      options.find((option) => option.id === "first"),
      { id: "first", label: "Account Mollie from community" }
    );
    assert.equal(
      options.some((option) => option.id === "second" || option.id === "third"),
      false
    );
    const serialized = JSON.stringify(options);
    assert.equal(serialized.includes(SECRET), false);
    assert.equal(serialized.includes(LEGACY), false);
    assert.equal(serialized.includes("test_other_secret"), false);
    assert.equal(serialized.includes("live_"), false);
  });

  it("resolves a named key without falling back to the legacy key", () => {
    rememberEnv();
    process.env.MOLLIE_API_KEY = LEGACY;
    process.env.MOLLIE_API_KEY_FIRST = SECRET;

    assert.equal(resolveMollieApiKey(null), LEGACY);
    assert.equal(resolveMollieApiKey("first"), SECRET);
    assert.throws(
      () => resolveMollieApiKey("second"),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal(error.message, "Mollie account second is not configured");
        assert.equal(error.message.includes(LEGACY), false);
        assert.equal(error.message.includes(SECRET), false);
        return true;
      }
    );
  });
});
