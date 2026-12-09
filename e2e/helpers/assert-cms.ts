import { expect, type Page } from "@playwright/test";

export const assertCmsLocked = async (page: Page, userId: string) => {
  await page.goto(`/dashboard/${userId}/payment`);
  await expect(page.getByTestId("payment-status")).toBeVisible();
  await expect(page.getByTestId("dashboard-nav-map-info")).toHaveCount(0);
  await expect(page.getByTestId("dashboard-nav-events")).toHaveCount(0);
  await expect(page.getByTestId("dashboard-nav-qr-scan")).toHaveCount(0);

  await page.goto(`/dashboard/${userId}/map-info`);
  await expect(page).toHaveURL(new RegExp(`/dashboard/${userId}/payment`));
};

export const assertPendingReview = async (page: Page, userId: string) => {
  await page.goto(`/dashboard/${userId}/payment`);
  await expect(page.getByTestId("payment-status")).toHaveText(
    /in review/i
  );
  await expect(page.getByTestId("mollie-pay-now")).toHaveCount(0);
  await expect(
    page.getByTestId("participant-access-banner")
  ).toBeVisible();
  await assertCmsLocked(page, userId);
};

export const assertAwaitingExternalPayment = async (
  page: Page,
  userId: string
) => {
  await page.goto(`/dashboard/${userId}/payment`);
  await expect(page.getByTestId("payment-status")).toHaveText(
    /payment will be confirmed/i
  );
  await expect(page.getByTestId("mollie-pay-now")).toHaveCount(0);
};

export const assertAwaitingInvoice = async (page: Page, userId: string) => {
  await page.goto(`/dashboard/${userId}/payment`);
  await expect(page.getByTestId("payment-status")).toHaveText(
    /preparing your invoice/i
  );
  await expect(page.getByTestId("mollie-pay-now")).toHaveCount(0);
};

export const assertAwaitingPayment = async (page: Page, userId: string) => {
  await page.goto(`/dashboard/${userId}/payment`);
  await expect(page.getByTestId("payment-status")).toHaveText(
    /payment is ready/i
  );
  await expect(page.getByTestId("mollie-pay-now")).toBeVisible();
  await expect(page.getByTestId("payment-total")).toBeVisible();
};

export const assertInactive = async (page: Page, userId: string) => {
  await page.goto(`/dashboard/${userId}/payment`);
  await expect(page.getByTestId("participant-access-banner")).toContainText(
    /tour is closed/i
  );
  await expect(page.getByTestId("dashboard-nav-map-info")).toHaveCount(0);
};

export const assertCmsUnlocked = async (page: Page, userId: string) => {
  await page.goto(`/dashboard/${userId}/payment`);
  await expect(page.getByTestId("payment-status")).toHaveText(
    /payment received/i
  );
  await expect(page.getByTestId("mollie-pay-now")).toHaveCount(0);
  await expect(page.getByTestId("dashboard-nav-map-info")).toBeVisible();
  await expect(page.getByTestId("dashboard-nav-events")).toBeVisible();

  await page.goto(`/dashboard/${userId}/map-info`);
  await expect(page).toHaveURL(new RegExp(`/dashboard/${userId}/map-info`));
  await expect(page.getByTestId("participant-access-banner")).toHaveCount(0);
};
