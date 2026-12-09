import { readParticipantPlanLimits } from "@/lib/addons/addon-order-store";
import { AddonPurchasesList } from "@/components/dashboard/addons/addon-purchases-list";
import { AddonShop } from "@/components/dashboard/addons/addon-shop";
import { AddonPaymentReturnRefresh } from "@/components/payments/checkout-return-refresh";
import { getDashboardAuth } from "@/lib/dashboard/get-dashboard-auth";
import {
  listAddonPurchases,
  ownedAddonQuantities,
} from "@/lib/addons/addon-purchase";
import { toMediaUrl } from "@/lib/media/media-url";
import { createAdminClient } from "@/utils/supabase/adminClient";

export default async function DashboardAddonsPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ return?: string }>;
}) {
  const { userId } = await params;
  const { return: paymentReturn } = await searchParams;
  const auth = await getDashboardAuth(userId);
  const canViewTarget =
    auth.isMod || auth.loggedInUserId === userId;
  const subjectUserId = canViewTarget ? userId : auth.loggedInUserId;
  const canShop =
    auth.loggedInUserId === userId &&
    auth.isParticipant &&
    auth.participantStatus === "accepted" &&
    auth.is_active &&
    (auth.isMod || auth.access === "full");

  const admin = await createAdminClient();
  const [purchases, catalogResult, planLimits] = await Promise.all([
    listAddonPurchases(admin, subjectUserId),
    canShop
      ? admin
          .from("participation_addons")
          .select(
            "id, label, description, price, currency, max_quantity, image_url"
          )
          .eq("is_enabled", true)
          .order("order_by")
      : Promise.resolve({ data: [], error: null }),
    canShop
      ? readParticipantPlanLimits(admin, subjectUserId)
      : Promise.resolve(null),
  ]);

  const hasPendingAddonOrder = purchases.some(
    (purchase) =>
      purchase.source === "addon_order" && purchase.status === "pending"
  );
  const allowedAddonIds = new Set(planLimits?.allowedAddonIds ?? []);
  const catalog = catalogResult.error
    ? []
    : (catalogResult.data ?? [])
        .filter((addon) => allowedAddonIds.has(String(addon.id)))
        .map((addon) => ({
          id: String(addon.id),
          label: String(addon.label),
          description: String(addon.description ?? ""),
          price: Number(addon.price),
          currency: String(addon.currency ?? "EUR"),
          maxQuantity:
            addon.max_quantity == null ? null : Number(addon.max_quantity),
          imageUrl: addon.image_url
            ? toMediaUrl(String(addon.image_url)) ?? null
            : null,
        }));

  return (
    <div className="mini-padding flex flex-col gap-10 px-6 text-black">
      <AddonPaymentReturnRefresh
        isPaymentReturn={paymentReturn === "1"}
        hasPendingAddonOrder={hasPendingAddonOrder}
      />
      <div className="space-y-2">
        <h1 className="title-text">Add-ons</h1>
        {paymentReturn === "1" ? (
          <p role="status">
            Payment received by Mollie. This page updates once the payment is
            confirmed.
          </p>
        ) : null}
      </div>

      {canShop ? (
        <section className="space-y-3">
          <AddonShop
            addons={catalog}
            ownedByAddonId={ownedAddonQuantities(purchases)}
          />
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-xl">Purchases</h2>
        <AddonPurchasesList
          purchases={purchases}
          userId={subjectUserId}
          canManage={auth.loggedInUserId === subjectUserId}
        />
      </section>
    </div>
  );
}
