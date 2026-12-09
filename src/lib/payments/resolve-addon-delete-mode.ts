export const resolveAddonDeleteMode = (
  hasOrders: boolean
): "soft" | "hard" => (hasOrders ? "soft" : "hard");
