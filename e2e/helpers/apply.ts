import { expect, type Page } from "@playwright/test";
import { acceptCookies, startAsGuest } from "./auth";
import {
  confirmUserEmail,
  findUserIdByEmail,
  getLatestOrder,
} from "./supabase";

export type E2eAccount = {
  email: string;
  password: string;
  userId: string;
  firstName: string;
  lastName: string;
};

export type ApplyOptions = {
  invoiceFirst?: boolean;
  selectFirstAddon?: boolean;
};

const uniqueStamp = () =>
  `${Date.now()}${Math.floor(Math.random() * 1000)}`;

const waitForUserId = async (email: string) => {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const userId = await findUserIdByEmail(email);
    if (userId) return userId;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Could not find auth user for ${email}`);
};

export const createE2eAccount = (): Omit<E2eAccount, "userId"> => {
  const stamp = uniqueStamp();
  return {
    email: `e2e.${stamp}@example.com`,
    password: "E2eTestPass1!",
    firstName: "E2E",
    lastName: stamp.slice(-6),
  };
};

const fillIfVisible = async (page: Page, selector: string, value: string) => {
  const field = page.locator(selector);
  await expect(field).toBeVisible();
  await field.fill(value);
};

const clickNext = async (page: Page, label = /next step/i) => {
  await page.getByRole("button", { name: label }).click();
};

const completeAddonsIfPresent = async (
  page: Page,
  selectFirstAddon: boolean
) => {
  const heading = page.getByRole("heading", { name: /add-ons/i });
  const extraEmail = page.locator("#glue_communication_email");
  await Promise.race([
    heading.waitFor({ state: "visible", timeout: 15_000 }).catch(() => null),
    extraEmail.waitFor({ state: "visible", timeout: 15_000 }).catch(() => null),
  ]);

  if (!(await heading.isVisible().catch(() => false))) return;

  if (selectFirstAddon) {
    const firstAddon = page.locator('input[type="checkbox"][aria-label]').first();
    if (await firstAddon.count()) {
      await firstAddon.check();
    }
  }
  await clickNext(page);
};

const completeExtraData = async (page: Page, email: string) => {
  await fillIfVisible(page, "#glue_communication_email", email);
  await clickNext(page);
};

const completeMap = async (page: Page) => {
  await page.locator("#no_address").check();
  await clickNext(page);
};

const completeInvoice = async (
  page: Page,
  options: { invoiceFirst: boolean; acceptTerms: boolean; email: string }
) => {
  await fillIfVisible(page, "#invoice_company_name", "E2E Company");
  await fillIfVisible(page, "#invoice_zip_code", "1012AB");
  await fillIfVisible(page, "#invoice_address", "Dam 1");
  await fillIfVisible(page, "#invoice_country", "Netherlands");
  await fillIfVisible(page, "#invoice_city", "Amsterdam");

  const poRadios = page.locator('input[name="requires-po"]');
  const offersInvoice = (await poRadios.count()) > 0;
  if (options.invoiceFirst && !offersInvoice) {
    throw new Error("The selected plan does not offer invoice payment");
  }
  if (offersInvoice && options.invoiceFirst) {
    await poRadios.nth(1).check();
    await fillIfVisible(page, "#vat_number", "NL123456789B01");
    await fillIfVisible(page, "#accounts_payable_name", "AP Desk");
    await fillIfVisible(page, "#invoice_email", options.email);
    await fillIfVisible(page, "#po_number", "PO-E2E-1");
  } else if (offersInvoice) {
    await poRadios.nth(0).check();
  }

  if (options.acceptTerms) {
    const terms = page.locator("#invoice-termsAccepted");
    if (await terms.count()) {
      await terms.check();
    }
  }

  const submit = page.getByRole("button", {
    name: /next step|submit request|^submit$/i,
  });
  await submit.click();
};

const completeAccount = async (
  page: Page,
  account: Omit<E2eAccount, "userId">
) => {
  await fillIfVisible(page, "#firstName", account.firstName);
  await fillIfVisible(page, "#lastName", account.lastName);
  await fillIfVisible(page, "#email", account.email);
  await fillIfVisible(page, "#password", account.password);
  const terms = page.locator("#account-termsAccepted");
  await expect(terms).toBeVisible();
  await terms.check();
  await page.getByRole("button", { name: /^submit$/i }).click();
};

export const applyAsNewParticipant = async (
  page: Page,
  options: ApplyOptions = {}
): Promise<E2eAccount> => {
  const invoiceFirst = options.invoiceFirst ?? false;
  const selectFirstAddon = options.selectFirstAddon ?? true;
  const account = createE2eAccount();

  await startAsGuest(page);
  await page.goto("/participate");
  await acceptCookies(page.context(), page);

  if (
    await page
      .getByText(/applications are currently closed/i)
      .isVisible()
      .catch(() => false)
  ) {
    throw new Error(
      "Applications are closed on this environment; payment e2e cannot apply"
    );
  }

  await selectPlanForApply(page, invoiceFirst);

  await completeAddonsIfPresent(page, selectFirstAddon);
  await completeExtraData(page, account.email);
  await completeMap(page);
  await completeInvoice(page, {
    invoiceFirst,
    acceptTerms: false,
    email: account.email,
  });
  await completeAccount(page, account);

  await page.waitForURL((url) => url.pathname === "/", { timeout: 60_000 });

  const userId = await waitForUserId(account.email);
  await confirmUserEmail(userId);

  return { ...account, userId };
};

export const applyForReactivation = async (
  page: Page,
  account: E2eAccount,
  options: ApplyOptions = {}
) => {
  const invoiceFirst = options.invoiceFirst ?? false;
  const selectFirstAddon = options.selectFirstAddon ?? true;

  await page.goto("/participate?intent=reactivation");
  await selectPlanForApply(page, invoiceFirst);

  await completeAddonsIfPresent(page, selectFirstAddon);
  await completeExtraData(page, account.email);
  await completeMap(page);
  await completeInvoice(page, {
    invoiceFirst,
    acceptTerms: true,
    email: account.email,
  });

  await page.waitForURL((url) => url.pathname === "/", { timeout: 60_000 });
  const order = await getLatestOrder(account.userId);
  if (order?.order_intent !== "reactivation") {
    throw new Error("Reactivation did not create a reactivation order");
  }
};

const assertApplicationsOpen = async (page: Page) => {
  if (
    await page
      .getByText(/applications are currently closed/i)
      .isVisible()
      .catch(() => false)
  ) {
    throw new Error(
      "Applications are closed on this environment; payment e2e cannot apply"
    );
  }
};

const selectPlanForApply = async (page: Page, invoiceFirst: boolean) => {
  if (invoiceFirst) {
    const invoicePlan = page
      .locator("article")
      .filter({ has: page.getByRole("heading", { name: /^MEDIUM$/i }) });
    const selectPlan = invoicePlan.getByRole("link", { name: /select plan/i });
    await expect(selectPlan).toBeVisible({ timeout: 20_000 });
    await selectPlan.click();
    await page.waitForURL(/\/participate\/apply/);
    return;
  }

  const selectPlan = page.getByRole("button", { name: /select plan/i }).first();
  await expect(selectPlan).toBeVisible({ timeout: 20_000 });
  await selectPlan.click();
  await page.waitForURL(/\/participate\/apply/);
};

export const registerAsVisitor = async (page: Page): Promise<E2eAccount> => {
  const account = createE2eAccount();

  await startAsGuest(page);
  await page.goto("/sign-up");
  await acceptCookies(page.context(), page);

  await fillIfVisible(page, "#firstName", account.firstName);
  await fillIfVisible(page, "#lastName", account.lastName);
  await fillIfVisible(page, "#email", account.email);
  await fillIfVisible(page, "#password", account.password);

  await page.locator("#birthDate").click();
  await page.getByRole("option", { name: "25–34" }).click();

  await page.locator("#areaId").click();
  const areaOption = page.getByRole("option").first();
  await expect(areaOption).toBeVisible({ timeout: 10_000 });
  await areaOption.click();

  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/sign-up"), {
    timeout: 60_000,
  });

  const userId = await waitForUserId(account.email);
  await confirmUserEmail(userId);

  return { ...account, userId };
};

export const applyAsLoggedInVisitor = async (
  page: Page,
  account: E2eAccount,
  options: ApplyOptions = {},
) => {
  const invoiceFirst = options.invoiceFirst ?? false;
  const selectFirstAddon = options.selectFirstAddon ?? true;

  await page.goto("/participate");
  await acceptCookies(page.context(), page);
  await assertApplicationsOpen(page);
  await selectPlanForApply(page, invoiceFirst);
  await completeAddonsIfPresent(page, selectFirstAddon);
  await completeExtraData(page, account.email);
  await completeMap(page);
  await completeInvoice(page, {
    invoiceFirst,
    acceptTerms: true,
    email: account.email,
  });

  await expect(page.getByRole("heading", { name: /^account$/i })).toHaveCount(0);
  await page.waitForURL((url) => url.pathname === "/", { timeout: 60_000 });
};

export const resumeVisitorApplicationAfterLogin = async (
  page: Page,
  account: E2eAccount,
  options: ApplyOptions = {},
) => {
  const invoiceFirst = options.invoiceFirst ?? false;
  const selectFirstAddon = options.selectFirstAddon ?? false;

  await startAsGuest(page);
  await page.goto("/participate");
  await acceptCookies(page.context(), page);
  await assertApplicationsOpen(page);
  await selectPlanForApply(page, invoiceFirst);

  await completeAddonsIfPresent(page, selectFirstAddon);
  await completeExtraData(page, account.email);
  await completeMap(page);
  await completeInvoice(page, {
    invoiceFirst,
    acceptTerms: false,
    email: account.email,
  });
  await completeAccount(page, account);

  await page.waitForURL(/\/login/, { timeout: 30_000 });

  const form = page.locator("#login-form");
  await form.waitFor({ state: "visible", timeout: 30_000 });
  await form.locator("#email").fill(account.email);
  await form.locator("#password").fill(account.password);
  await Promise.all([
    page.waitForURL(/\/participate\/apply/, { timeout: 30_000 }),
    form.getByRole("button", { name: /log in/i }).click(),
  ]);

  await expect(page.locator("#invoice_company_name")).toHaveValue("E2E Company", {
    timeout: 20_000,
  });
  const terms = page.locator("#invoice-termsAccepted");
  if ((await terms.count()) > 0 && !(await terms.isChecked())) {
    await terms.check();
  }
  await page.getByRole("button", { name: /^submit$/i }).click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 60_000 });
};
