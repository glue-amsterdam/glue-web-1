import type { ParticipationIntent } from "@/schemas/participationSchemas";
import type { OrderIntent } from "@/schemas/paymentSchemas";

export const getOrderIntent = (
  resolvedIntent: ParticipationIntent
): OrderIntent | null => {
  if (resolvedIntent === "upgrade") return null;
  return resolvedIntent;
};
