import { NextResponse, type NextRequest } from "next/server";
import {
  buildLoginHref,
  captureReturnPath,
} from "@/lib/auth/post-auth-redirect";
import { buildSignUpRedirect } from "@/lib/proxy/protected-routes";
import { refreshSession } from "@/lib/proxy/refresh-session";

const USERS_ADMIN_ENTRY_PATH = "/dashboard/users-admin";

export const handleUserAuth = async (
  request: NextRequest,
): Promise<NextResponse> => {
  const { response, user } = await refreshSession(request);

  if (!user) {
    if (request.nextUrl.pathname === USERS_ADMIN_ENTRY_PATH) {
      const returnTo = captureReturnPath(
        request.nextUrl.pathname,
        request.nextUrl.search
      );
      return NextResponse.redirect(
        new URL(buildLoginHref({ returnTo }), request.url)
      );
    }

    return buildSignUpRedirect(request);
  }

  return response;
};
