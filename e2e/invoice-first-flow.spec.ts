import { test, expect } from "@playwright/test";
import { applyAsNewParticipant, type E2eAccount } from "./helpers/apply";
import {
  assertAwaitingExternalPayment,
  assertAwaitingPayment,
  assertCmsUnlocked,
} from "./helpers/assert-cms";
import { ensureParticipantDashboard } from "./helpers/auth";
import { payCurrentOrder } from "./helpers/mollie";
import {
  approveParticipantViaUi,
  assertModeratorInvoiceFirstBilling,
  assertParticipantHidesInvoiceDetails,
  expectOrderStatus,
  settleExternalPayment,
  withModeratorPage,
} from "./helpers/moderation";
import { deleteE2eUser, getLatestOrder, getParticipantRow } from "./helpers/supabase";

test.describe("invoice-first payment", () => {
  let account: E2eAccount | null = null;

  test.afterEach(async () => {
    if (!account) return;
    await deleteE2eUser(account.userId).catch(() => undefined);
    account = null;
  });

  test("a Mollie link without an invoice number unlocks after payment", async ({
    page,
    browser,
    request,
  }) => {
    account = await applyAsNewParticipant(page, { invoiceFirst: true });
    await ensureParticipantDashboard(page, account);

    await withModeratorPage(browser, async (modPage) => {
      await approveParticipantViaUi(modPage, account!.userId, {
        settlement: "mollie",
      });
    });
    await expectOrderStatus(account.userId, "awaiting_payment");
    const order = await getLatestOrder(account.userId);
    expect(order?.payment_regime).toBe("invoice_first");
    expect(order?.mollie_detail).toBeNull();
    expect(order?.mollie_payment_link_url).toBeTruthy();

    await assertAwaitingPayment(page, account.userId);
    await payCurrentOrder(page, request, account.userId);
    await assertCmsUnlocked(page, account.userId);
    expect((await getParticipantRow(account.userId))?.is_active).toBe(true);
  });

  test("a Mollie link keeps the invoice number for Exact", async ({
    page,
    browser,
    request,
  }) => {
    account = await applyAsNewParticipant(page, { invoiceFirst: true });
    await ensureParticipantDashboard(page, account);
    await assertParticipantHidesInvoiceDetails(page, account.userId);

    await withModeratorPage(browser, async (modPage) => {
      await assertModeratorInvoiceFirstBilling(
        modPage,
        account!.userId,
        account!.email
      );
      await approveParticipantViaUi(modPage, account!.userId, {
        settlement: "mollie",
        mollieDetail: "2026-0042",
      });
      await assertModeratorInvoiceFirstBilling(
        modPage,
        account!.userId,
        account!.email
      );
      await expect(modPage.getByTestId("payment-mollie-detail")).toHaveValue(
        "2026-0042"
      );
      await modPage.getByTestId("payment-mollie-detail").fill("2026-0099");
      await modPage.getByTestId("save-mollie-detail").click();
      await expect
        .poll(async () => (await getLatestOrder(account!.userId))?.mollie_detail, {
          timeout: 30_000,
        })
        .toBe("2026-0099");
    });
    await expectOrderStatus(account.userId, "awaiting_payment");
    expect((await getLatestOrder(account.userId))?.mollie_detail).toBe("2026-0099");

    await payCurrentOrder(page, request, account.userId);
    await assertCmsUnlocked(page, account.userId);

    await withModeratorPage(browser, async (modPage) => {
      await modPage.goto(`/dashboard/${account!.userId}/participant-details`);
      await expect(
        modPage.getByTestId("payment-mollie-detail-readonly")
      ).toHaveText("2026-0099");
      await expect(modPage.getByTestId("payment-mollie-detail")).toHaveCount(0);
    });
  });

  test("an outside payment stays pending until the moderator settles it", async ({
    page,
    browser,
  }) => {
    account = await applyAsNewParticipant(page, { invoiceFirst: true });
    await ensureParticipantDashboard(page, account);

    await withModeratorPage(browser, async (modPage) => {
      await approveParticipantViaUi(modPage, account!.userId, {
        settlement: "external",
      });
    });
    await expectOrderStatus(account.userId, "awaiting_invoice");
    expect((await getLatestOrder(account.userId))?.settlement_channel).toBe(
      "external"
    );
    expect((await getLatestOrder(account.userId))?.mollie_payment_link_id).toBeNull();

    await assertAwaitingExternalPayment(page, account.userId);

    await withModeratorPage(browser, async (modPage) => {
      await modPage.goto(`/dashboard/${account!.userId}/participant-details`);
      await modPage.getByTestId("settle-external-payment").click();
      await expect(modPage.getByRole("alertdialog")).toBeVisible();
      await modPage.getByRole("button", { name: /^cancel$/i }).click();
      await expect(modPage.getByRole("alertdialog")).toHaveCount(0);
      expect((await getLatestOrder(account!.userId))?.payment_status).toBe(
        "awaiting_invoice"
      );
      await settleExternalPayment(modPage, account!.userId);
    });
    await page.goto(`/dashboard/${account.userId}/payment`);
    await expect(page.getByTestId("payment-status")).toHaveText(
      /profile is unlocked/i
    );
    await expect(page.getByTestId("dashboard-nav-map-info")).toBeVisible();
    expect((await getParticipantRow(account.userId))?.is_active).toBe(true);
  });
});
