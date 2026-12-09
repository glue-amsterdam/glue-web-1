import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildOrderFromApplication } from "@/lib/payments/build-order-from-application";
import {
  computeOrderTotal,
  formatMollieAmount,
} from "@/lib/payments/compute-order-total";
import { getOrderIntent } from "@/lib/payments/get-order-intent";
import {
  canEnablePayment,
  getNextStatusOnApprove,
} from "@/lib/payments/payment-status-transitions";
import { resolveAddonDeleteMode } from "@/lib/payments/resolve-addon-delete-mode";
import {
  isDashboardRouteAllowed,
  isMolliePaymentReturnHold,
  profileWriteError,
  resolveParticipantAccess,
} from "@/lib/payments/resolve-participant-access";
import { resolvePaymentRegime } from "@/lib/payments/resolve-payment-regime";
import type { BillingDetails } from "@/schemas/paymentSchemas";

const billing: BillingDetails = {
  vat_number: "NL1",
  accounts_payable_name: "AP",
  invoice_email: "ap@acme.example",
  po_number: "PO-1",
  vendor_number: null,
  kvk_number: null,
  internal_reference: null,
};

const catalog = [
  { id: "flag", label: "Beach flag", price: 25.5, is_enabled: true },
  { id: "insta", label: "Extra post", price: 10, is_enabled: false },
];

describe("computeOrderTotal", () => {
  it("adds plan and add-on prices in cents", () => {
    const total = computeOrderTotal({
      planPrice: 100.1,
      addons: [{ price: 0.2 }, { price: 19.9 }],
    });
    assert.equal(total.totalCents, 12020);
    assert.equal(total.totalAmount, 120.2);
    assert.equal(formatMollieAmount(total.totalCents), "120.20");
  });
});

describe("payment regime and transitions", () => {
  it("maps the PO question to a regime", () => {
    assert.equal(resolvePaymentRegime(false), "direct");
    assert.equal(resolvePaymentRegime(true), "invoice_first");
  });

  it("waives a zero total and holds invoice-first orders", () => {
    assert.equal(getNextStatusOnApprove("direct", 0), "waived");
    assert.equal(getNextStatusOnApprove("direct", 80), "awaiting_payment");
    assert.equal(getNextStatusOnApprove("invoice_first", 80), "awaiting_invoice");
    assert.equal(canEnablePayment("awaiting_invoice"), true);
    assert.equal(canEnablePayment("awaiting_payment"), false);
  });
});

describe("resolveParticipantAccess", () => {
  const base = {
    participantStatus: "accepted",
    isActive: true,
    latestOrderStatus: "paid" as const,
    isMod: false,
  };

  it("gives full access to a moderator", () => {
    assert.equal(
      resolveParticipantAccess({ ...base, isMod: true, latestOrderStatus: null }),
      "full"
    );
  });

  it("asks an active accepted participant with no current order to pay", () => {
    assert.equal(
      resolveParticipantAccess({ ...base, latestOrderStatus: null }),
      "awaiting_payment"
    );
  });

  it("blocks an accepted participant who has not paid", () => {
    assert.equal(
      resolveParticipantAccess({ ...base, latestOrderStatus: "awaiting_payment" }),
      "awaiting_payment"
    );
  });

  it("unlocks paid and waived participants", () => {
    assert.equal(resolveParticipantAccess(base), "full");
    assert.equal(
      resolveParticipantAccess({ ...base, latestOrderStatus: "waived" }),
      "full"
    );
  });

  it("blocks a declined participant", () => {
    assert.equal(
      resolveParticipantAccess({ ...base, participantStatus: "declined" }),
      "declined"
    );
  });

  it("blocks last year's paid participant once they are inactive", () => {
    assert.equal(
      resolveParticipantAccess({
        ...base,
        isActive: false,
        latestOrderStatus: "paid",
      }),
      "inactive"
    );
  });

  it("keeps an approved reactivation locked until payment", () => {
    assert.equal(
      resolveParticipantAccess({
        ...base,
        isActive: false,
        latestOrderStatus: "awaiting_payment",
      }),
      "awaiting_payment"
    );
    assert.equal(
      resolveParticipantAccess({
        ...base,
        isActive: false,
        latestOrderStatus: "awaiting_invoice",
      }),
      "awaiting_invoice"
    );
  });
});

describe("dashboard route gate", () => {
  it("allows payment and visitor data while payment is pending", () => {
    assert.equal(isDashboardRouteAllowed("payment", "awaiting_payment"), true);
    assert.equal(isDashboardRouteAllowed("visitor-data", "awaiting_invoice"), true);
    assert.equal(
      isDashboardRouteAllowed("participant-details", "awaiting_payment"),
      false
    );
    assert.equal(isDashboardRouteAllowed("map-info", "inactive"), false);
    assert.equal(isDashboardRouteAllowed("events", "pending_review"), false);
    assert.equal(isDashboardRouteAllowed("participant-details", "full"), true);
  });

  it("holds participant-details only for Mollie return while payment is pending", () => {
    assert.equal(
      isMolliePaymentReturnHold({
        segment: "participant-details",
        access: "awaiting_payment",
        returnParam: "1",
      }),
      true
    );
    assert.equal(
      isMolliePaymentReturnHold({
        segment: "participant-details",
        access: "awaiting_payment",
        returnParam: null,
      }),
      false
    );
    assert.equal(
      isMolliePaymentReturnHold({
        segment: "payment",
        access: "awaiting_payment",
        returnParam: "1",
      }),
      false
    );
  });

  it("blocks profile writes until the order is paid or waived", () => {
    assert.equal(profileWriteError("awaiting_payment"), "Complete your payment before editing your profile");
    assert.equal(profileWriteError("awaiting_invoice") !== null, true);
    assert.equal(profileWriteError("full"), null);
  });
});

describe("buildOrderFromApplication", () => {
  it("snapshots enabled add-ons and the direct regime", () => {
    const result = buildOrderFromApplication(
      { label: "Studio", price: 100, currency: "EUR" },
      catalog,
      { addons: [{ id: "flag", quantity: 1 }], requiresPoOrVendor: false },
      "new"
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.order.orderIntent, "new");
    assert.equal(result.order.paymentRegime, "direct");
    assert.equal(result.order.totalAmount, 125.5);
    assert.equal(result.order.lines[0]?.priceSnapshot, 25.5);
    assert.equal(result.order.lines[0]?.quantity, 1);
  });

  it("multiplies an add-on by quantity and rejects a quantity above the max", () => {
    const limited = [
      { ...catalog[0], max_quantity: 2 },
    ];
    const accepted = buildOrderFromApplication(
      { label: "Studio", price: 100, currency: "EUR" },
      limited,
      { addons: [{ id: "flag", quantity: 2 }], requiresPoOrVendor: false },
      "new"
    );
    assert.equal(accepted.ok, true);
    if (!accepted.ok) return;
    assert.equal(accepted.order.totalAmount, 151);
    assert.equal(accepted.order.lines[0]?.quantity, 2);

    const rejected = buildOrderFromApplication(
      { label: "Studio", price: 100, currency: "EUR" },
      limited,
      { addons: [{ id: "flag", quantity: 3 }], requiresPoOrVendor: false },
      "new"
    );
    assert.equal(rejected.ok, false);
  });

  it("rejects a disabled add-on", () => {
    const result = buildOrderFromApplication(
      { label: "Studio", price: 100, currency: "EUR" },
      catalog,
      { addons: [{ id: "insta", quantity: 1 }], requiresPoOrVendor: false },
      "new"
    );
    assert.equal(result.ok, false);
  });

  it("requires billing details for the invoice-first regime", () => {
    const missing = buildOrderFromApplication(
      { label: "Studio", price: 100, currency: "EUR" },
      catalog,
      { addons: [], requiresPoOrVendor: true },
      "reactivation"
    );
    assert.equal(missing.ok, false);

    const present = buildOrderFromApplication(
      { label: "Studio", price: 100, currency: "EUR" },
      catalog,
      { addons: [], requiresPoOrVendor: true, billingDetails: billing },
      "reactivation"
    );
    assert.equal(present.ok, true);
    if (!present.ok) return;
    assert.equal(present.order.orderIntent, "reactivation");
    assert.equal(present.order.paymentRegime, "invoice_first");
  });

  it("rejects an add-on the plan does not allow", () => {
    const result = buildOrderFromApplication(
      {
        label: "Studio",
        price: 100,
        currency: "EUR",
        allowedAddonIds: [],
      },
      catalog,
      { addons: [{ id: "flag", quantity: 1 }], requiresPoOrVendor: false },
      "new"
    );
    assert.equal(result.ok, false);
  });

  it("rejects invoice payment when the plan does not allow it", () => {
    const result = buildOrderFromApplication(
      {
        label: "Studio",
        price: 100,
        currency: "EUR",
        allowsInvoice: false,
      },
      catalog,
      { addons: [], requiresPoOrVendor: true, billingDetails: billing },
      "new"
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(
      result.error,
      "Invoice payment is not available for this package"
    );
  });

  it("keeps direct payment when invoice is disabled and the add-on is allowed", () => {
    const result = buildOrderFromApplication(
      {
        label: "Studio",
        price: 100,
        currency: "EUR",
        allowsInvoice: false,
        allowedAddonIds: ["flag"],
      },
      catalog,
      { addons: [{ id: "flag", quantity: 1 }], requiresPoOrVendor: false },
      "new"
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.order.paymentRegime, "direct");
    assert.equal(result.order.totalAmount, 125.5);
  });

  it("does not create an order for an upgrade", () => {
    assert.equal(getOrderIntent("upgrade"), null);
    const result = buildOrderFromApplication(
      { label: "Studio", price: 100, currency: "EUR" },
      catalog,
      { addons: [], requiresPoOrVendor: false },
      "upgrade"
    );
    assert.equal(result.ok, false);
  });
});

describe("resolveAddonDeleteMode", () => {
  it("soft-deletes an add-on that already appears on an order", () => {
    assert.equal(resolveAddonDeleteMode(true), "soft");
    assert.equal(resolveAddonDeleteMode(false), "hard");
  });
});
