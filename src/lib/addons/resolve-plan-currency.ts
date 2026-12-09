const PLAN_CURRENCY_FALLBACK = "EUR";

export const resolveSharedPlanCurrency = (
  currencies: Array<string | null | undefined>
): string => {
  const counts = new Map<string, number>();

  for (const value of currencies) {
    const code = value?.trim().toUpperCase();
    if (!code) continue;
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }

  let selected = PLAN_CURRENCY_FALLBACK;
  let best = 0;
  for (const [code, count] of counts) {
    if (count > best) {
      selected = code;
      best = count;
    }
  }

  return selected;
};
