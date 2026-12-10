import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { Client } from "mollie-api-typescript";
import { resolveE2eMollieApiKey } from "./env";
import { getLatestOrder } from "./supabase";

const paymentLinkIdFromHref = (href: string | null) => {
  const match = href?.match(/pl_[A-Za-z0-9]+/);
  return match?.[0] ?? null;
};

const getMollie = (accountId: string | null | undefined) =>
  new Client({ security: { apiKey: resolveE2eMollieApiKey(accountId) } });

const waitForPaidPaymentId = async (
  paymentLinkId: string,
  accountId: string | null,
) => {
  const mollie = getMollie(accountId);
  const deadline = Date.now() + 60_000;

  while (Date.now() < deadline) {
    const listed = await mollie.paymentLinks.listPayments({ paymentLinkId });
    const payments =
      listed.result?.embedded?.payments ??
      (
        listed as {
          _embedded?: { payments?: Array<{ id: string; status: string }> };
        }
      )._embedded?.payments ??
      [];
    const paid = payments.find(
      (payment) =>
        String(payment.status) === "paid" && payment.id.startsWith("tr_")
    );
    if (paid?.id) return paid.id;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }

  throw new Error(
    `No paid Mollie payment appeared on payment link ${paymentLinkId}`
  );
};

const clickIfVisible = async (locator: Locator) => {
  const candidate = locator.first();
  try {
    await candidate.waitFor({ state: "visible", timeout: 4_000 });
    await candidate.click();
    return true;
  } catch {
    return false;
  }
};

const waitForAppReturn = async (page: Page) => {
  await page.waitForURL(/\/dashboard\/.+\/(participant-details|payment)/, {
    timeout: 60_000,
    waitUntil: "commit",
  });
};

export const completeMollieTestCheckout = async (page: Page) => {
  await page.waitForURL(/mollie/i, { timeout: 30_000 });

  const paidButton = page.getByRole("button", { name: /^(paid|success)$/i });
  if (await clickIfVisible(paidButton)) {
    await waitForAppReturn(page);
    return;
  }

  const ideal = page
    .getByRole("button", { name: /ideal/i })
    .or(page.getByRole("link", { name: /ideal/i }))
    .or(page.getByText(/^iDEAL$/));
  await clickIfVisible(ideal);

  const testBank = page
    .getByRole("button", { name: /^ING$/ })
    .or(page.getByRole("button", { name: /ABN AMRO/i }));
  await clickIfVisible(testBank);

  const paidStatus = page.getByRole("radio", { name: /^paid$/i });
  await paidStatus.waitFor({ state: "visible", timeout: 20_000 });
  await paidStatus.check();
  await page.getByRole("button", { name: /continue/i }).click();

  await waitForAppReturn(page);
};

export const payCurrentOrder = async (
  page: Page,
  request: APIRequestContext,
  userId: string
) => {
  await page.goto(`/dashboard/${userId}/payment`);
  const pay = page.getByTestId("mollie-pay-now");
  await expect(pay).toBeVisible();

  const href = await pay.getAttribute("href");
  const fromHref = paymentLinkIdFromHref(href);
  const order = await getLatestOrder(userId);
  const paymentLinkId = fromHref ?? order?.mollie_payment_link_id;
  if (!paymentLinkId) {
    throw new Error("Could not resolve the Mollie payment link id");
  }

  await pay.click();
  await completeMollieTestCheckout(page);

  const isPaid = async () =>
    (await getLatestOrder(userId))?.payment_status === "paid";

  if (!(await isPaid())) {
    const accountId = (await getLatestOrder(userId))?.mollie_account_id ?? null;
    const paymentId = await waitForPaidPaymentId(paymentLinkId, accountId);
    const webhookPath = accountId
      ? `/api/webhooks/mollie/${accountId}`
      : "/api/webhooks/mollie";
    const webhook = await request.post(webhookPath, {
      form: { id: paymentId },
    });
    if (webhook.status() !== 200 && !(await isPaid())) {
      throw new Error(
        `Mollie webhook failed (${webhook.status()}): ${await webhook.text()}`
      );
    }
  }

  await expect
    .poll(async () => (await getLatestOrder(userId))?.payment_status, {
      timeout: 30_000,
    })
    .toBe("paid");
};
