import { expect, type Browser, type Page } from "@playwright/test";
import { acceptCookies, loginAsModerator } from "./auth";
import { getLatestOrder } from "./supabase";

export const withModeratorPage = async <T>(
  browser: Browser,
  run: (page: Page) => Promise<T>
): Promise<T> => {
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await acceptCookies(context, page);
    await loginAsModerator(page);
    return await run(page);
  } finally {
    await context.close();
  }
};

const paymentModerationStatus = (page: Page) =>
  page.getByTestId("payment-moderation-status").first();

export const approveParticipantViaUi = async (
  page: Page,
  userId: string,
  options: {
    settlement?: "mollie" | "external";
    mollieDetail?: string;
  } = {}
) => {
  await page.goto(`/dashboard/${userId}/participant-details`);
  await expect(
    page.getByRole("alert").filter({ hasText: "Pending Approval" }).first()
  ).toBeVisible();

  await page.getByRole("button", { name: /^accept$/i }).first().click();
  const dialog = page.getByRole("alertdialog").first();
  // Accept opens the confirmation dialog. Older builds saved the form with
  // Update before that dialog appeared.
  try {
    await expect(dialog).toBeVisible({ timeout: 5_000 });
  } catch {
    const update = page.getByRole("button", { name: /^update$/i }).first();
    await expect(update).toBeEnabled();
    await update.click();
    await expect(dialog).toBeVisible();
  }
  if (options.settlement === "mollie") {
    await page.getByTestId("settlement-mollie").check();
  }
  if (options.settlement === "external") {
    await page.getByTestId("settlement-external").check();
  }
  if (options.mollieDetail) {
    await page.getByTestId("mollie-detail").fill(options.mollieDetail);
  }
  await page.getByRole("button", { name: /accept without email/i }).click();

  await expect(paymentModerationStatus(page)).toHaveText(
    /awaiting (payment|invoice)/i,
    { timeout: 30_000 }
  );
};

export const approveParticipantViaApi = async (page: Page, userId: string) => {
  const response = await page.request.post(`/api/participants/${userId}/approve`, {
    data: { sendEmail: false },
  });
  if (!response.ok()) {
    const body = await response.text();
    throw new Error(`Approve API failed (${response.status()}): ${body}`);
  }
};

export const settleExternalPayment = async (page: Page, userId: string) => {
  await page.goto(`/dashboard/${userId}/participant-details`);
  await expect(paymentModerationStatus(page)).toHaveText(/awaiting invoice/i);
  await page.getByTestId("settle-external-payment").first().click();
  await expect
    .poll(async () => (await getLatestOrder(userId))?.payment_status, {
      timeout: 30_000,
    })
    .toBe("paid");
};

export const enablePaymentLink = async (page: Page, userId: string) => {
  await page.goto(`/dashboard/${userId}/participant-details`);
  await expect(paymentModerationStatus(page)).toHaveText(/awaiting invoice/i);
  await page.getByTestId("enable-payment-link").first().click();
  await expect
    .poll(async () => (await getLatestOrder(userId))?.payment_status, {
      timeout: 30_000,
    })
    .toBe("awaiting_payment");
  await page.reload();
  await expect(paymentModerationStatus(page)).toHaveText(/awaiting payment/i);
};

export const expectOrderStatus = async (
  userId: string,
  status: string
) => {
  await expect
    .poll(async () => (await getLatestOrder(userId))?.payment_status, {
      timeout: 30_000,
    })
    .toBe(status);
};
