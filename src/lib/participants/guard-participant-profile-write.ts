import {
  profileWriteError,
  resolveParticipantAccess,
} from "@/lib/payments/resolve-participant-access";
import { selectCurrentOrder } from "@/lib/payments/select-current-order";
import type { PaymentStatus } from "@/schemas/paymentSchemas";
import { getIsPlatformMod } from "@/lib/permissions/get-is-mod";
import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

export const guardParticipantProfileWrite = async (
  targetUserId: string
): Promise<NextResponse | null> => {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isMod = await getIsPlatformMod(supabase, user.id);
  if (isMod) {
    return null;
  }

  if (user.id !== targetUserId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [{ data: participantDetails }, orderResult] = await Promise.all([
    supabase
      .from("participant_details")
      .select("is_active, status")
      .eq("user_id", targetUserId)
      .maybeSingle(),
    supabase
      .from("participant_orders")
      .select("payment_status")
      .eq("user_id", targetUserId)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
  ]);

  const isActive = participantDetails?.is_active ?? false;
  const participantStatus = participantDetails?.status ?? null;
  const latestOrderStatus = orderResult.error
    ? isActive && participantStatus === "accepted"
      ? "waived"
      : null
    : ((selectCurrentOrder(orderResult.data ?? [])?.payment_status ??
        null) as PaymentStatus | null);

  const error = profileWriteError(
    resolveParticipantAccess({
      participantStatus,
      isActive,
      latestOrderStatus,
      isMod: false,
    })
  );

  if (error) {
    return NextResponse.json({ error }, { status: 403 });
  }

  return null;
};
