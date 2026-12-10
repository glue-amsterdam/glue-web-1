import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isSafeReturnTo,
  resolvePostAuthRedirect,
} from "@/lib/auth/post-auth-redirect";

describe("participate return path", () => {
  it("allows returning to an in-progress application", () => {
    const returnTo =
      "/participate/apply?planId=11111111-1111-1111-1111-111111111111";

    assert.equal(isSafeReturnTo(returnTo), true);
    assert.equal(resolvePostAuthRedirect(returnTo), returnTo);
  });

  it("rejects a protocol-relative participate path", () => {
    assert.equal(isSafeReturnTo("//evil.example/participate"), false);
  });
});
