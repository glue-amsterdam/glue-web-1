import { test, expect } from "@playwright/test";
import { applyForReactivation } from "./helpers/apply";
import {
  assertAwaitingPayment,
  assertCmsUnlocked,
  assertInactive,
} from "./helpers/assert-cms";
import { ensureParticipantDashboard } from "./helpers/auth";
import { createPaidParticipant } from "./helpers/flow";
import { payCurrentOrder } from "./helpers/mollie";
import {
  approveParticipantViaApi,
  expectOrderStatus,
  withModeratorPage,
} from "./helpers/moderation";
import {
  deleteE2eUser,
  getLatestOrder,
  getOrderArchive,
  getParticipantRow,
  clearAddonOrderArchive,
  listAddonPurchaseLabels,
  restoreTour,
  seedPaidAddonPurchase,
  snapshotTour,
  type TourSnapshot,
} from "./helpers/supabase";
import {
  closeTourWithCarryover,
  openNewTour,
  withAdminPage,
} from "./helpers/tour";

test.describe("annual renewal", () => {
  const createdUserIds: string[] = [];
  let tourSnapshot: TourSnapshot | null = null;

  test.afterEach(async () => {
    if (tourSnapshot) {
      await restoreTour(tourSnapshot).catch((error) => {
        console.error("Failed to restore tour snapshot", error);
      });
      tourSnapshot = null;
    }

    await Promise.all(
      createdUserIds.splice(0).map((userId) =>
        deleteE2eUser(userId).catch(() => undefined)
      )
    );
  });

  test("an inactive participant pays again before the CMS unlocks", async ({
    page,
    browser,
    request,
  }) => {
    const account = await createPaidParticipant(browser, page, request, {
      createdUserIds,
    });
    await assertCmsUnlocked(page, account.userId);

    tourSnapshot = await snapshotTour();
    await withAdminPage(browser, async (adminPage) => {
      await closeTourWithCarryover(adminPage, {
        includeUserIds: [],
        excludeUserIds: [account.userId],
      });
    });

    const previousOrderId = (await getLatestOrder(account.userId))?.id;
    await expect
      .poll(async () => (await getParticipantRow(account.userId))?.is_active)
      .toBe(false);
    if (previousOrderId) {
      const archived = await getOrderArchive(previousOrderId);
      expect(archived?.payment_status).toBe("paid");
      expect(archived?.archived_at).toBeTruthy();
    }
    await ensureParticipantDashboard(page, account);
    await assertInactive(page, account.userId);
    await expect(page.getByTestId("payment-status")).toHaveCount(0);
    await expect(page.getByText(/no payment for this tour/i)).toBeVisible();

    await applyForReactivation(page, account);
    await withModeratorPage(browser, async (modPage) => {
      await approveParticipantViaApi(modPage, account.userId);
    });
    await expectOrderStatus(account.userId, "awaiting_payment");
    expect((await getLatestOrder(account.userId))?.order_intent).toBe(
      "reactivation"
    );
    expect((await getParticipantRow(account.userId))?.is_active).toBe(false);

    await assertAwaitingPayment(page, account.userId);
    await payCurrentOrder(page, request, account.userId);
    await assertCmsUnlocked(page, account.userId);
    expect((await getParticipantRow(account.userId))?.is_active).toBe(true);
  });

  test("closing and reopening the tour starts a new payment cycle", async ({
    page,
    browser,
    request,
  }) => {
    const carried = await createPaidParticipant(browser, page, request, {
      createdUserIds,
    });
    const addonLabel = `E2E flag ${carried.userId.slice(0, 8)}`;
    const addonOrderId = await seedPaidAddonPurchase(carried.userId, addonLabel);
    const excluded = await createPaidParticipant(browser, page, request, {
      createdUserIds,
    });

    tourSnapshot = await snapshotTour();
    await withAdminPage(browser, async (adminPage) => {
      await closeTourWithCarryover(adminPage, {
        includeUserIds: [carried.userId],
        excludeUserIds: [excluded.userId],
      });
    });

    await expect
      .poll(async () => (await getParticipantRow(excluded.userId))?.is_active)
      .toBe(false);
    await expect
      .poll(async () => (await getParticipantRow(carried.userId))?.is_active)
      .toBe(true);
    expect(await listAddonPurchaseLabels(carried.userId)).not.toContain(
      addonLabel
    );

    await ensureParticipantDashboard(page, excluded);
    await assertInactive(page, excluded.userId);
    await expect(page.getByText(/payment received/i)).toHaveCount(0);

    await ensureParticipantDashboard(page, carried);
    await page.goto(`/dashboard/${carried.userId}/map-info`);
    await expect(page).toHaveURL(
      new RegExp(`/dashboard/${carried.userId}/payment`)
    );
    await expect(page.getByText(/payment received/i)).toHaveCount(0);
    await page.getByTestId("start-tour-renewal").click();
    await expect(page.getByTestId("mollie-pay-now")).toBeVisible({
      timeout: 30_000,
    });
    expect((await getLatestOrder(carried.userId))?.order_intent).toBe(
      "renewal"
    );

    await payCurrentOrder(page, request, carried.userId);
    await assertCmsUnlocked(page, carried.userId);
    await page.goto(`/dashboard/${carried.userId}/add-ons`);
    await expect(page.getByText(addonLabel)).toHaveCount(0);
    await expect(page.getByText(/have not bought any add-ons/i)).toBeVisible();

    await clearAddonOrderArchive(addonOrderId);
    expect(await listAddonPurchaseLabels(carried.userId)).toContain(addonLabel);

    await withAdminPage(browser, async (adminPage) => {
      await openNewTour(adminPage);
    });

    expect(await listAddonPurchaseLabels(carried.userId)).not.toContain(
      addonLabel
    );

    await ensureParticipantDashboard(page, carried);
    await assertCmsUnlocked(page, carried.userId);
    await ensureParticipantDashboard(page, excluded);
    await assertInactive(page, excluded.userId);
  });
});
