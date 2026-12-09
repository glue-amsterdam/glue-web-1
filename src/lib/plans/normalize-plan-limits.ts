export const normalizePlanLimits = (row: {
  allows_invoice?: boolean | null;
  allowed_addon_ids?: unknown;
} | null | undefined) => ({
  allows_invoice: row?.allows_invoice ?? true,
  allowed_addon_ids: Array.isArray(row?.allowed_addon_ids)
    ? row.allowed_addon_ids.filter(
        (id): id is string => typeof id === "string"
      )
    : [],
});
