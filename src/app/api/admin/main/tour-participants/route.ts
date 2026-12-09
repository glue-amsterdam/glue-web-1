import { archiveCurrentTourPayments } from "@/lib/tour/archive-current-tour-payments";
import { createAdminClient } from "@/utils/supabase/adminClient";
import { revalidateParticipantVisibilityCaches } from "@/lib/participants/revalidate-participant-visibility-caches";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const adminToken = cookieStore.get("admin_token");

  if (!adminToken) {
    return NextResponse.json(
      { error: "Unauthorized: Admin access required" },
      { status: 403 }
    );
  }

  try {
    // Use admin client to bypass RLS when fetching participants for tour management
    const supabase = await createAdminClient();
    
    // Check if we need to fetch current active participants (before closing) or previous tour participants (after closing)
    const { searchParams } = new URL(request.url);
    const mode = searchParams.get("mode") || "current"; // "current" or "previous"

    let participantQuery = supabase
      .from("participant_details")
      .select(
        `
        user_id,
        slug,
        status,
        is_active,
        was_active_last_year,
        display_name
      `
      )
      .eq("status", "accepted");

    if (mode === "current") {
      // Fetch CURRENT active participants (before closing tour)
      // These are the participants that will be snapshotted
      participantQuery = participantQuery.eq("is_active", true);
    } else {
      // Fetch PREVIOUS tour participants (after closing, was_active_last_year = true)
      participantQuery = participantQuery.eq("was_active_last_year", true);
    }
    
    participantQuery = participantQuery.order("user_id");
    
    const { data: participants, error } = await participantQuery;

    if (error) {
      console.error("Error fetching participants:", error);
      return NextResponse.json(
        { error: "Failed to fetch participants" },
        { status: 500 }
      );
    }

    const { data: paidRows, error: paidError } = await supabase
      .from("participant_paid_users")
      .select("user_id");
    const paidIds = new Set(
      paidError ? [] : (paidRows ?? []).map((row) => row.user_id)
    );

    return NextResponse.json(
      (participants ?? []).map((participant) => ({
        ...participant,
        tour_paid: paidIds.has(participant.user_id),
      }))
    );
  } catch (error) {
    console.error("Error in GET /api/admin/main/tour-participants:", error);
    return NextResponse.json(
      { error: "Failed to fetch participants" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  const cookieStore = await cookies();
  const adminToken = cookieStore.get("admin_token");

  if (!adminToken) {
    return NextResponse.json(
      { error: "Unauthorized: Admin access required" },
      { status: 403 }
    );
  }

  try {
    // Use admin client to bypass RLS when updating participant status during tour closing
    const supabase = await createAdminClient();
    const { participantIds } = await request.json();

    if (!Array.isArray(participantIds)) {
      return NextResponse.json(
        { error: "participantIds must be an array" },
        { status: 400 }
      );
    }

    // First, set all participants with was_active_last_year = true to is_active = false
    const { error: deactivateError } = await supabase
      .from("participant_details")
      .update({ is_active: false })
      .eq("was_active_last_year", true);

    if (deactivateError) {
      console.error("Error deactivating participants:", deactivateError);
      return NextResponse.json(
        { error: "Failed to update participant status" },
        { status: 500 }
      );
    }

    // Then, set the selected participants to is_active = true
    if (participantIds.length > 0) {
      const { error: activateError } = await supabase
        .from("participant_details")
        .update({ is_active: true })
        .in("user_id", participantIds)
        .eq("was_active_last_year", true);

      if (activateError) {
        console.error("Error activating selected participants:", activateError);
        return NextResponse.json(
          { error: "Failed to update selected participants" },
          { status: 500 }
        );
      }
    }

    // Get counts for response
    const { count: totalCount } = await supabase
      .from("participant_details")
      .select("*", { count: "exact", head: true })
      .eq("was_active_last_year", true);

    const { count: activeCount } = await supabase
      .from("participant_details")
      .select("*", { count: "exact", head: true })
      .eq("was_active_last_year", true)
      .eq("is_active", true);

    await archiveCurrentTourPayments(supabase);

    await revalidateParticipantVisibilityCaches(supabase);

    return NextResponse.json({
      message: "Participant carryover updated successfully",
      totalParticipants: totalCount || 0,
      activeParticipants: activeCount || 0,
      inactiveParticipants: (totalCount || 0) - (activeCount || 0),
    });
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
