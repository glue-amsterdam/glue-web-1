import { test, expect } from "@playwright/test";
import { applyAsNewParticipant, type E2eAccount } from "./helpers/apply";
import {
  assertAwaitingPayment,
  assertCmsUnlocked,
  assertPendingReview,
} from "./helpers/assert-cms";
import { ensureParticipantDashboard } from "./helpers/auth";
import { payCurrentOrder } from "./helpers/mollie";
import {
  approveParticipantViaUi,
  assertModeratorCompanyInvoiceDetails,
  assertParticipantHidesInvoiceDetails,
  expectOrderStatus,
  withModeratorPage,
} from "./helpers/moderation";
import { deleteE2eUser, getLatestOrder, getParticipantRow } from "./helpers/supabase";

test.describe("Mollie payment gateway — direct", () => {
  let account: E2eAccount | null = null;

  test.afterEach(async () => {
    if (!account) return;
    await deleteE2eUser(account.userId).catch(() => undefined);
    account = null;
  });

  test("direct payment unlocks the CMS after the webhook", async ({
    page,
    browser,
    request,
  }) => {
    account = await applyAsNewParticipant(page);
    await ensureParticipantDashboard(page, account);
    await assertPendingReview(page, account.userId);
    await assertParticipantHidesInvoiceDetails(page, account.userId);

    await withModeratorPage(browser, async (modPage) => {
      await assertModeratorCompanyInvoiceDetails(modPage, account!.userId);
      await expect(modPage.getByText("VAT number")).toHaveCount(0);
      await expect(modPage.getByTestId("payment-mollie-detail")).toHaveCount(0);
      await approveParticipantViaUi(modPage, account!.userId);
      await assertModeratorCompanyInvoiceDetails(modPage, account!.userId);
    });
    await expectOrderStatus(account.userId, "awaiting_payment");

    await assertAwaitingPayment(page, account.userId);
    const order = await getLatestOrder(account.userId);
    expect(order?.payment_regime).toBe("direct");
    await expect(page.getByTestId("payment-plan")).toContainText(
      order?.plan_label_snapshot ?? ""
    );

    await payCurrentOrder(page, request, account.userId);
    await assertCmsUnlocked(page, account.userId);

    const participant = await getParticipantRow(account.userId);
    expect(participant?.is_active).toBe(true);
    expect(participant?.status).toBe("accepted");
  });
});
