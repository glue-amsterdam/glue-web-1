import { test, expect } from "@playwright/test";
import {
  applyAsLoggedInVisitor,
  registerAsVisitor,
  resumeVisitorApplicationAfterLogin,
  type E2eAccount,
} from "./helpers/apply";
import {
  assertAwaitingPayment,
  assertCmsUnlocked,
  assertPendingReview,
} from "./helpers/assert-cms";
import { ensureParticipantDashboard } from "./helpers/auth";
import { payCurrentOrder } from "./helpers/mollie";
import {
  approveParticipantViaUi,
  expectOrderStatus,
  withModeratorPage,
} from "./helpers/moderation";
import {
  countAuthUsersByEmail,
  countVisitorRowsByEmail,
  deleteE2eUser,
  findUserIdByEmail,
  getLatestOrder,
  getParticipantRow,
} from "./helpers/supabase";

const assertSameVisitorAccount = async (account: E2eAccount) => {
  expect(await findUserIdByEmail(account.email)).toBe(account.userId);
  expect(await countVisitorRowsByEmail(account.email)).toBe(1);
  expect(await countAuthUsersByEmail(account.email)).toBe(1);

  const participant = await getParticipantRow(account.userId);
  expect(participant?.status).toBe("pending");

  const order = await getLatestOrder(account.userId);
  expect(order?.payment_status).toBe("awaiting_approval");
  expect(order?.order_intent).toBe("new");
};

test.describe("Visitor account becomes a participant", () => {
  let account: E2eAccount | null = null;

  test.afterEach(async () => {
    if (!account) return;
    await deleteE2eUser(account.userId).catch(() => undefined);
    account = null;
  });

  test("logged-in visitor applies, pays, and unlocks the CMS", async ({
    page,
    browser,
    request,
  }) => {
    account = await registerAsVisitor(page);
    await expect(page.getByTestId("visitor-apply-to-participate")).toBeVisible();

    await applyAsLoggedInVisitor(page, account);
    await assertSameVisitorAccount(account);

    await ensureParticipantDashboard(page, account);
    await assertPendingReview(page, account.userId);

    await withModeratorPage(browser, async (modPage) => {
      await approveParticipantViaUi(modPage, account!.userId);
    });
    await expectOrderStatus(account.userId, "awaiting_payment");

    await assertAwaitingPayment(page, account.userId);
    const order = await getLatestOrder(account.userId);
    expect(order?.payment_regime).toBe("direct");

    await payCurrentOrder(page, request, account.userId);
    await assertCmsUnlocked(page, account.userId);

    const participant = await getParticipantRow(account.userId);
    expect(participant?.is_active).toBe(true);
    expect(participant?.status).toBe("accepted");
    expect(await countAuthUsersByEmail(account.email)).toBe(1);
  });

  test("existing visitor logs in from the application and keeps the same account", async ({
    page,
  }) => {
    account = await registerAsVisitor(page);
    await resumeVisitorApplicationAfterLogin(page, account);
    await assertSameVisitorAccount(account);
  });
});
