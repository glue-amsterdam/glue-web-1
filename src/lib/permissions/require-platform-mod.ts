import { getIsPlatformMod } from "@/lib/permissions/get-is-mod";
import { createAdminClient } from "@/utils/supabase/adminClient";
import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

type RequireModResult =
  | { ok: true; userId: string }
  | { ok: false; response: NextResponse };

export const requirePlatformMod = async (): Promise<RequireModResult> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const isModerator = await getIsPlatformMod(supabase, user.id);
  if (!isModerator) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  return { ok: true, userId: user.id };
};

export const requirePlatformModerator = async () => {
  const auth = await requirePlatformMod();
  if (!auth.ok) {
    const error = auth.response.status === 401 ? "Unauthorized" : "Forbidden";
    return { ok: false as const, error };
  }

  return {
    ok: true as const,
    userId: auth.userId,
    admin: createAdminClient(),
  };
};
