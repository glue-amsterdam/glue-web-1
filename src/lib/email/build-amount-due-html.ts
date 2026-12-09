export type AmountDueAddon = {
  label: string;
  amount: number;
};

export type AmountDue = {
  currency: string;
  planLabel: string;
  planAmount: number;
  addons: AmountDueAddon[];
  totalAmount: number;
};

export const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export const formatAmountDue = (currency: string, amount: number) => {
  const formatted = Number.isFinite(amount) ? amount.toFixed(2) : "0.00";
  return `${currency} ${formatted}`.trim();
};

export const buildAmountDueHtml = (amountDue: AmountDue) => {
  const addonItems =
    amountDue.addons.length > 0
      ? amountDue.addons
          .map(
            (addon) =>
              `<li>${escapeHtml(addon.label)}: ${formatAmountDue(amountDue.currency, addon.amount)}</li>`
          )
          .join("")
      : "<li>Add-ons: none</li>";

  return `
    <h2>Amount due</h2>
    <ul>
      <li>Plan (${escapeHtml(amountDue.planLabel)}): ${formatAmountDue(amountDue.currency, amountDue.planAmount)}</li>
      ${addonItems}
      <li><strong>Total: ${formatAmountDue(amountDue.currency, amountDue.totalAmount)}</strong></li>
    </ul>
  `;
};
