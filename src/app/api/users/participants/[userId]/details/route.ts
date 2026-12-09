import { filterParticipantDetailsPayload } from "@/lib/participants/filter-participant-details-payload";
import { guardParticipantProfileWrite } from "@/lib/participants/guard-participant-profile-write";
import {
  hasProfileImage,
  requiresProfileImage,
} from "@/lib/participants/require-profile-image";
import {
  hasParticipantVisibilityChanged,
  revalidateExhibitorSlugPaths,
  revalidateParticipantVisibilityCaches,
} from "@/lib/participants/revalidate-participant-visibility-caches";
import { getIsPlatformMod } from "@/lib/permissions/get-is-mod";
import type { ParticipantDetails } from "@/schemas/participantDetailsSchemas";
import { participantDetailsSchema } from "@/schemas/participantDetailsSchemas";
import { OPEN_PAYMENT_STATUSES } from "@/lib/payments/payment-status-transitions";
import { createAdminClient } from "@/utils/supabase/adminClient";
import { createClient } from "@/utils/supabase/server";
import {
  checkDisplayNumberAvailable,
  normalizeDisplayNumberInput,
} from "@/lib/numbers/check-display-number-available";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId } = await params;

  if (!userId) {
    return NextResponse.json({ error: "User ID is required" }, { status: 400 });
  }

  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("participant_details")
      .select("*")
      .eq("user_id", userId)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return NextResponse.json(
          { error: "user info not found" },
          { status: 404 }
        );
      }
      console.error("Error fetching participant details:", error);
      return NextResponse.json(
        { error: "Failed to fetch participant details" },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "user info not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}

const applyReactivationSideEffects = (data: ParticipantDetails) => {
  if (data.reactivation_status === "declined") {
    data.is_active = false;
  } else if (data.reactivation_status === "pending") {
    data.reactivation_requested = true;
  }
};

const resolvePlanType = async (
  supabase: Awaited<ReturnType<typeof createClient>>,
  data: ParticipantDetails
): Promise<ParticipantDetails> => {
  if (!data.plan_id) {
    return data;
  }

  if (data.plan_type) {
    return data;
  }

  const { data: plan } = await supabase
    .from("plans")
    .select("plan_type")
    .eq("plan_id", data.plan_id)
    .maybeSingle();
  const planType = typeof plan?.plan_type === "string" ? plan.plan_type : null;

  if (planType) {
    data.plan_type = planType;
  }

  return data;
};

async function handleRequest(
  request: Request,
  userId: string,
  action: "update" | "create"
) {
  if (!userId) {
    return NextResponse.json({ error: "User ID is required" }, { status: 400 });
  }

  const denied = await guardParticipantProfileWrite(userId);
  if (denied) return denied;

  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const isMod = await getIsPlatformMod(supabase, user.id);

    const body = await request.json();
    const parsed = participantDetailsSchema.parse(body);

    let existing: ParticipantDetails | null = null;
    if (action === "update") {
      const { data } = await supabase
        .from("participant_details")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      existing = data as ParticipantDetails | null;
    }

    let validatedData = filterParticipantDetailsPayload(parsed, existing, isMod);
    validatedData = await resolvePlanType(supabase, validatedData);

    if (isMod) {
      const normalizedDisplayNumber = normalizeDisplayNumberInput(
        validatedData.display_number
      );
      if (normalizedDisplayNumber) {
        const availability = await checkDisplayNumberAvailable({
          supabase,
          displayNumber: normalizedDisplayNumber,
          entityType: "participant",
          entityId: userId,
        });

        if (availability.error) {
          console.error("Error checking display number:", availability.error);
          return NextResponse.json(
            { error: "Failed to check display number availability" },
            { status: 500 }
          );
        }

        if (!availability.isAvailable) {
          return NextResponse.json(
            {
              error: "Display number is already in use",
              occupants: availability.occupants,
            },
            { status: 409 }
          );
        }
      }
    }

    if (action === "update") {
      applyReactivationSideEffects(validatedData);

      const mustHaveProfileImage = await requiresProfileImage(
        supabase,
        userId,
        isMod
      );

      if (mustHaveProfileImage) {
        const participantHasProfileImage = await hasProfileImage(
          supabase,
          userId
        );

        if (!participantHasProfileImage) {
          return NextResponse.json(
            {
              error:
                "At least one profile image is required before saving your profile.",
            },
            { status: 400 }
          );
        }
      }

      const { data, error } = await supabase
        .from("participant_details")
        .update(validatedData)
        .eq("user_id", userId)
        .select()
        .single();

      if (error) {
        console.error("Error updating participant details:", error);
        return NextResponse.json(
          { error: "Failed to update participant details" },
          { status: 500 }
        );
      }

      if (!data) {
        return NextResponse.json(
          { error: "Participant details not found" },
          { status: 404 }
        );
      }

      const updatedDetails = data as ParticipantDetails;

      if (updatedDetails.status === "declined") {
        const admin = await createAdminClient();
        await admin
          .from("participant_orders")
          .update({ payment_status: "canceled" })
          .eq("user_id", userId)
          .is("archived_at", null)
          .in("payment_status", OPEN_PAYMENT_STATUSES);
      }

      if (hasParticipantVisibilityChanged(existing, updatedDetails)) {
        await revalidateParticipantVisibilityCaches(supabase);
      }

      revalidateExhibitorSlugPaths(existing?.slug, updatedDetails.slug);

      return NextResponse.json(data);
    }

    const { data, error } = await supabase
      .from("participant_details")
      .insert({ ...validatedData, user_id: userId })
      .select()
      .single();

    if (error) {
      console.error("Error creating participant details:", error);
      return NextResponse.json(
        { error: "Failed to create participant details" },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Participant details not found" },
        { status: 404 }
      );
    }

    await revalidateParticipantVisibilityCaches(supabase);

    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("Zod validation error:", error.issues);
      return NextResponse.json(
        { error: "Invalid participant data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId } = await params;
  return handleRequest(request, userId, "create");
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId } = await params;
  return handleRequest(request, userId, "update");
}
