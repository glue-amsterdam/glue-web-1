import { buildAdminUserDetail } from "@/lib/admin/build-admin-user-detail";
import {
  listAddonPurchases,
  type AddonPurchase,
} from "@/lib/addons/addon-purchase";
import { selectCurrentOrder } from "@/lib/payments/select-current-order";
import { getIsPlatformMod } from "@/lib/permissions/get-is-mod";
import type { AdminUserAddonLine, AdminVisitorData } from "@/types/admin-user";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/adminClient";
import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

type MollieIds = {
  paymentId: string | null;
  paymentLinkId: string | null;
};

const asId = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

const loadMollieIds = async (
  admin: SupabaseClient,
  purchases: AddonPurchase[]
): Promise<Map<string, MollieIds>> => {
  const idsFor = (source: AddonPurchase["source"]) => [
    ...new Set(
      purchases
        .filter(
          (purchase) =>
            purchase.source === source &&
            (purchase.status === "pending" || purchase.status === "paid")
        )
        .map((purchase) => purchase.orderId)
    ),
  ];
  const applicationIds = idsFor("application");
  const shopIds = idsFor("addon_order");

  const [applicationResult, shopResult] = await Promise.all([
    applicationIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : admin
          .from("participant_orders")
          .select("id, mollie_payment_id, mollie_payment_link_id")
          .in("id", applicationIds),
    shopIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : admin
          .from("addon_orders")
          .select("id, mollie_payment_id, mollie_payment_link_id")
          .in("id", shopIds),
  ]);

  if (applicationResult.error) {
    console.error(
      "Error fetching ticket Mollie ids:",
      applicationResult.error
    );
  }
  if (shopResult.error) {
    console.error("Error fetching add-on Mollie ids:", shopResult.error);
  }

  const ids = new Map<string, MollieIds>();
  for (const row of [
    ...(applicationResult.data ?? []),
    ...(shopResult.data ?? []),
  ]) {
    ids.set(String(row.id), {
      paymentId: asId(row.mollie_payment_id),
      paymentLinkId: asId(row.mollie_payment_link_id),
    });
  }
  return ids;
};

const toAdminAddonLines = (
  purchases: AddonPurchase[],
  mollieIds: Map<string, MollieIds>
): AdminUserAddonLine[] =>
  purchases.flatMap((purchase) => {
    if (purchase.status !== "pending" && purchase.status !== "paid") {
      return [];
    }
    const mollie = mollieIds.get(purchase.orderId);
    return [
      {
        lineId: purchase.lineId,
        orderId: purchase.orderId,
        label: purchase.label,
        quantity: purchase.quantity,
        unitPrice: purchase.unitPrice,
        currency: purchase.currency,
        status: purchase.status,
        source: purchase.source,
        molliePaymentId: mollie?.paymentId ?? null,
        molliePaymentLinkId: mollie?.paymentLinkId ?? null,
      },
    ];
  });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> }
): Promise<Response> {
  const { userId } = await params;

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const isModerator = await getIsPlatformMod(supabase, user.id);
    if (!isModerator) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const admin = await createAdminClient();
    const { data: authData, error: authError } =
      await admin.auth.admin.getUserById(userId);

    if (authError || !authData.user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const authUser = {
      id: authData.user.id,
      email: authData.user.email ?? null,
      created_at: authData.user.created_at,
    };

    const [
      visitorResult,
      participantResult,
      permissionsResult,
      invoiceResult,
      visitingHoursResult,
      ordersResult,
      addonPurchases,
    ] = await Promise.all([
      admin
        .from("visitor_data")
        .select(
          "id, email, first_name, last_name, full_name, display_name, birth_date, area_id"
        )
        .eq("auth_user_id", userId)
        .maybeSingle(),
      admin.from("participant_details").select("*").eq("user_id", userId).maybeSingle(),
      admin
        .from("user_permissions")
        .select("is_mod")
        .eq("user_id", userId)
        .maybeSingle(),
      admin.from("invoice_data").select("*").eq("user_id", userId).maybeSingle(),
      admin
        .from("visiting_hours")
        .select("day_id, hours")
        .eq("user_id", userId),
      admin
        .from("participant_orders")
        .select(
          "payment_status, payment_regime, plan_label_snapshot, total_amount, currency, created_at"
        )
        .eq("user_id", userId)
        .is("archived_at", null)
        .order("created_at", { ascending: false }),
      listAddonPurchases(admin, userId),
    ]);

    if (visitingHoursResult.error) {
      console.error("Error fetching visiting hours:", visitingHoursResult.error);
      return NextResponse.json(
        { error: "Failed to fetch visiting hours" },
        { status: 500 }
      );
    }

    if (ordersResult.error) {
      console.error("Error fetching participant orders:", ordersResult.error);
      return NextResponse.json(
        { error: "Failed to fetch payment" },
        { status: 500 }
      );
    }

    const currentOrder = selectCurrentOrder(
      (ordersResult.data ?? []).filter(
        (order) => order.payment_status !== "canceled"
      )
    );
    const payment = currentOrder
      ? {
          planLabel: String(currentOrder.plan_label_snapshot ?? ""),
          regime: String(currentOrder.payment_regime ?? ""),
          status: String(currentOrder.payment_status ?? ""),
          totalAmount: Number(currentOrder.total_amount ?? 0),
          currency: String(currentOrder.currency ?? "EUR"),
        }
      : null;
    const mollieIds = await loadMollieIds(admin, addonPurchases);
    const visibleAddonPurchases = toAdminAddonLines(addonPurchases, mollieIds);

    const visitorData = visitorResult.data as AdminVisitorData | null;
    const formattedVisitingHours =
      visitingHoursResult.data?.map((row) => ({
        day_id: row.day_id,
        hours: row.hours as Array<{ open: string; close: string }>,
      })) ?? [];

    const detail = buildAdminUserDetail({
      authUser,
      isMod: permissionsResult.data?.is_mod === true,
      visitorData,
      participantDetails: participantResult.data ?? null,
      invoiceData: invoiceResult.data ?? undefined,
      visitingHours:
        formattedVisitingHours.length > 0 ? formattedVisitingHours : undefined,
      payment,
      addonPurchases: visibleAddonPurchases,
    });

    return NextResponse.json(detail);
  } catch (error) {
    console.error(`Error in GET /api/users/${userId}:`, error);

    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { error: "Failed to fetch user data" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
