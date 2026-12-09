import type { SupabaseClient } from "@supabase/supabase-js";

const asString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

export const applyReactivationProfile = async (
  supabase: SupabaseClient,
  userId: string
) => {
  const { data: participantData, error } = await supabase
    .from("participant_details")
    .select("plan_id, plan_type, reactivation_notes")
    .eq("user_id", userId)
    .single();

  if (error || !participantData) {
    throw new Error("Failed to fetch participant details");
  }

  const notes = (participantData.reactivation_notes ?? null) as Record<
    string,
    unknown
  > | null;

  const participantUpdate: Record<string, unknown> = {
    status: "accepted",
    is_active: false,
    reactivation_requested: false,
    reactivation_status: "approved",
  };

  if (notes) {
    participantUpdate.plan_id = notes.plan_id ?? participantData.plan_id;
    participantUpdate.plan_type = notes.plan_type ?? participantData.plan_type;
    if (typeof notes.short_description === "string") {
      participantUpdate.short_description = notes.short_description;
    }
    if (Array.isArray(notes.phone_numbers)) {
      participantUpdate.phone_numbers = notes.phone_numbers;
    }
    if (Array.isArray(notes.visible_emails)) {
      participantUpdate.visible_emails = notes.visible_emails;
    }
    if (Array.isArray(notes.visible_websites)) {
      participantUpdate.visible_websites = notes.visible_websites;
    }
    if (typeof notes.glue_communication_email === "string") {
      participantUpdate.glue_communication_email = notes.glue_communication_email;
    }
    if (notes.social_media && typeof notes.social_media === "object") {
      participantUpdate.social_media = notes.social_media;
    }
  }

  const { error: participantError } = await supabase
    .from("participant_details")
    .update(participantUpdate)
    .eq("user_id", userId);
  if (participantError) throw participantError;

  if (!notes) return;

  const invoicePayload = {
    user_id: userId,
    invoice_company_name: asString(notes.invoice_company_name),
    invoice_zip_code: asString(notes.invoice_zip_code),
    invoice_address: asString(notes.invoice_address),
    invoice_country: asString(notes.invoice_country),
    invoice_city: asString(notes.invoice_city),
    invoice_extra: asString(notes.invoice_extra) ?? null,
  };
  const hasInvoiceFields = [
    invoicePayload.invoice_company_name,
    invoicePayload.invoice_zip_code,
    invoicePayload.invoice_address,
    invoicePayload.invoice_country,
    invoicePayload.invoice_city,
  ].every((value) => typeof value === "string" && value.length > 0);

  if (hasInvoiceFields) {
    const { data: existingInvoice } = await supabase
      .from("invoice_data")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    const write = existingInvoice
      ? supabase.from("invoice_data").update(invoicePayload).eq("user_id", userId)
      : supabase.from("invoice_data").insert(invoicePayload);
    const { error: invoiceError } = await write;
    if (invoiceError) throw invoiceError;
  }

  const { error: mapError } = await supabase
    .from("map_info")
    .update({
      formatted_address: asString(notes.formatted_address) ?? null,
      latitude: typeof notes.latitude === "number" ? notes.latitude : null,
      longitude: typeof notes.longitude === "number" ? notes.longitude : null,
      no_address: Boolean(notes.no_address),
      exhibition_space_preference:
        asString(notes.exhibition_space_preference) ?? null,
    })
    .eq("user_id", userId);
  if (mapError) throw mapError;
};
