import { expect, type Browser, type Page } from "@playwright/test";
import { acceptCookies, loginAsAdmin } from "./auth";
import { applyE2eCarryover, setTourStatus } from "./supabase";

export const withAdminPage = async <T>(
  browser: Browser,
  run: (page: Page) => Promise<T>
): Promise<T> => {
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await acceptCookies(context, page);
    await loginAsAdmin(page);
    return await run(page);
  } finally {
    await context.close();
  }
};

export const closeTourWithCarryover = async (
  page: Page,
  options: { includeUserIds: string[]; excludeUserIds: string[] }
) => {
  await page.goto("/admin/tour-management");
  const closeButton = page.locator("#close-tour");
  if (await closeButton.isDisabled()) {
    await setTourStatus("new");
    await page.reload();
  }
  await expect(closeButton).toBeEnabled({ timeout: 20_000 });
  await closeButton.click();

  const modal = page.getByTestId("participant-carryover-modal");
  await expect(modal).toBeVisible();

  for (const userId of options.excludeUserIds) {
    const row = page.getByTestId(`carryover-participant-${userId}`);
    await expect(row).toBeVisible();
    const checkbox = row.getByRole("checkbox");
    if (await checkbox.isChecked()) {
      await checkbox.click();
    }
  }

  for (const userId of options.includeUserIds) {
    const row = page.getByTestId(`carryover-participant-${userId}`);
    await expect(row).toBeVisible();
    const checkbox = row.getByRole("checkbox");
    if (!(await checkbox.isChecked())) {
      await checkbox.click();
    }
  }

  await modal.getByRole("button", { name: /save selection/i }).click();
  await expect(
    page.getByRole("heading", { name: /close current tour/i })
  ).toBeVisible();
  const carryoverResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/admin/main/tour-participants") &&
      response.request().method() === "PUT"
  );
  await page.getByRole("button", { name: /yes, close tour/i }).click();
  const carryover = await carryoverResponse;
  const carryoverBody = await carryover.text();
  expect(carryover.ok(), carryoverBody).toBeTruthy();
  await expect(page.locator("#close-tour")).toBeDisabled({ timeout: 60_000 });
  await applyE2eCarryover(options);
};

export const openNewTour = async (page: Page) => {
  await page.goto("/admin/tour-management");
  const openButton = page.locator("#open-tour");
  await expect(openButton).toBeEnabled({ timeout: 20_000 });
  await openButton.click();
  await expect(page.locator("#close-tour")).toBeEnabled({ timeout: 60_000 });
};
