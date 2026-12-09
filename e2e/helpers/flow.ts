import type { APIRequestContext, Browser, Page } from "@playwright/test";
import {
  applyAsNewParticipant,
  type ApplyOptions,
  type E2eAccount,
} from "./apply";
import { ensureParticipantDashboard } from "./auth";
import { payCurrentOrder } from "./mollie";
import {
  approveParticipantViaUi,
  expectOrderStatus,
  withModeratorPage,
} from "./moderation";

export const createPaidParticipant = async (
  browser: Browser,
  page: Page,
  request: APIRequestContext,
  options: ApplyOptions & { createdUserIds?: string[] } = {}
): Promise<E2eAccount> => {
  const account = await applyAsNewParticipant(page, options);
  options.createdUserIds?.push(account.userId);
  await withModeratorPage(browser, async (modPage) => {
    await approveParticipantViaUi(modPage, account.userId);
  });
  await expectOrderStatus(account.userId, "awaiting_payment");
  await ensureParticipantDashboard(page, account);
  await payCurrentOrder(page, request, account.userId);
  return account;
};
