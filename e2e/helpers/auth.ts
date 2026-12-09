import { type BrowserContext, type Page } from "@playwright/test";
import { getE2eEnv } from "./env";
import { confirmUserEmail, findUserIdByEmail } from "./supabase";

export const acceptCookies = async (context: BrowserContext, page?: Page) => {
  const origin = getE2eEnv().baseUrl.replace(/\/$/, "");
  await context.addCookies([
    {
      name: "session-cookie-consent",
      value: "true",
      url: origin,
      httpOnly: true,
      secure: origin.startsWith("https://"),
      sameSite: "Strict",
    },
  ]);

  if (!page) return;

  const banner = page.getByRole("contentinfo", { name: /cookie consent/i });
  if (await banner.isVisible().catch(() => false)) {
    await banner.getByRole("button", { name: /^accept$/i }).click();
  }
};

export const loginWithPassword = async (
  page: Page,
  email: string,
  password: string
) => {
  await acceptCookies(page.context());
  await page.goto("/login");
  await acceptCookies(page.context(), page);

  const form = page.locator("#login-form");
  await form.waitFor({ state: "visible", timeout: 30_000 });
  await form.locator("#email").fill(email);
  await form.locator("#password").fill(password);

  await Promise.all([
    page.waitForURL((url) => !url.pathname.endsWith("/login"), {
      timeout: 30_000,
      waitUntil: "commit",
    }),
    form.getByRole("button", { name: /log in/i }).click(),
  ]);
};

export const loginAsModerator = async (page: Page) => {
  const env = getE2eEnv();
  await loginWithPassword(page, env.modEmail, env.modPassword);
};

export const loginAsAdmin = async (page: Page) => {
  const env = getE2eEnv();
  await acceptCookies(page.context(), page);
  await page.goto("/admin/login");
  await page.getByPlaceholder("Enter your user name").fill(env.adminUser);
  await page.getByPlaceholder("Enter your password").fill(env.adminPassword);
  await page.getByRole("button", { name: /enter/i }).click();
  await page.waitForURL(/\/admin(?!\/login)/, { timeout: 20_000 });
};

export const loginParticipant = async (
  page: Page,
  email: string,
  password: string
) => {
  const userId = await findUserIdByEmail(email);
  if (userId) {
    await confirmUserEmail(userId);
  }
  await loginWithPassword(page, email, password);
};

export const startAsGuest = async (page: Page) => {
  await page.context().clearCookies();
  await acceptCookies(page.context());
};

export const switchToAccount = async (
  page: Page,
  account: { userId: string; email: string; password: string }
) => {
  await startAsGuest(page);
  await loginParticipant(page, account.email, account.password);
  await page.goto(`/dashboard/${account.userId}/payment`);
};

export const ensureParticipantDashboard = async (
  page: Page,
  account: { userId: string; email: string; password: string }
) => {
  await switchToAccount(page, account);
};
