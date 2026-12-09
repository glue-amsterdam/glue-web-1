export type AddonLineInput = {
  id: string;
  quantity: number;
};

export type AddonCatalogItem = {
  id: string;
  label: string;
  price: number;
  currency: string;
  is_enabled: boolean;
  max_quantity: number | null;
};

export type ValidatedAddonLine = {
  addonId: string;
  label: string;
  price: number;
  currency: string;
  quantity: number;
};

export type ValidateAddonLinesResult =
  | { ok: true; lines: ValidatedAddonLine[]; currency: string }
  | { ok: false; error: string };

export const validateAddonLines = (
  catalog: AddonCatalogItem[],
  input: AddonLineInput[],
  options: {
    allowEmpty?: boolean;
    ownedByAddonId?: Record<string, number>;
  } = {}
): ValidateAddonLinesResult => {
  if (input.length === 0) {
    if (options.allowEmpty) {
      return { ok: true, lines: [], currency: "EUR" };
    }
    return { ok: false, error: "Select at least one add-on" };
  }

  const seen = new Set<string>();
  const lines: ValidatedAddonLine[] = [];

  for (const selection of input) {
    if (seen.has(selection.id)) {
      return { ok: false, error: "Each add-on can appear once per order" };
    }
    seen.add(selection.id);

    const addon = catalog.find((item) => item.id === selection.id);
    if (!addon || !addon.is_enabled) {
      return { ok: false, error: `invalid_addon:${selection.id}` };
    }
    if (!Number.isInteger(selection.quantity) || selection.quantity < 1) {
      return { ok: false, error: `invalid_quantity:${selection.id}` };
    }
    const owned = options.ownedByAddonId?.[selection.id] ?? 0;
    if (
      addon.max_quantity != null &&
      owned + selection.quantity > addon.max_quantity
    ) {
      return { ok: false, error: `quantity_exceeds_max:${selection.id}` };
    }

    lines.push({
      addonId: addon.id,
      label: addon.label,
      price: addon.price,
      currency: addon.currency || "EUR",
      quantity: selection.quantity,
    });
  }

  const currency = lines[0]?.currency ?? "EUR";
  if (lines.some((line) => line.currency !== currency)) {
    return { ok: false, error: "mixed_currency" };
  }

  return { ok: true, lines, currency };
};
