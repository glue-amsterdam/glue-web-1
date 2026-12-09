import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildModeratorUsersAdminPath,
  buildUsersAdminPath,
  buildUsersAdminReviewUrl,
  parseUsersAdminFocusUserId,
} from "@/lib/admin/users-admin-review-url";

const USER_ID = "11111111-1111-4111-8111-111111111111";

describe("users admin review url", () => {
  it("keeps a uuid focus id and drops anything else", () => {
    assert.equal(parseUsersAdminFocusUserId(USER_ID), USER_ID);
    assert.equal(parseUsersAdminFocusUserId(`  ${USER_ID}  `), USER_ID);
    assert.equal(parseUsersAdminFocusUserId("not-a-user"), null);
    assert.equal(parseUsersAdminFocusUserId(null), null);
  });

  it("builds the stable dashboard path and the moderator redirect", () => {
    assert.equal(buildUsersAdminPath(null), "/dashboard/users-admin");
    assert.equal(
      buildUsersAdminPath(USER_ID),
      `/dashboard/users-admin?user=${USER_ID}`
    );
    assert.equal(
      buildModeratorUsersAdminPath("mod-1", USER_ID),
      `/dashboard/mod-1/users-admin?user=${USER_ID}`
    );
  });

  it("points the admin email at users admin for that buyer", () => {
    assert.equal(
      buildUsersAdminReviewUrl("https://glue.example/", USER_ID),
      `https://glue.example/dashboard/users-admin?user=${USER_ID}`
    );
  });
});
