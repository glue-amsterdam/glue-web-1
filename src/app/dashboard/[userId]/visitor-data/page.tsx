import { VisitorDataClient } from "@/app/dashboard/[userId]/visitor-data/visitor-data-client";
import { getDashboardAuth } from "@/lib/dashboard/get-dashboard-auth";
import { generateDashboardSectionMetadata } from "@/lib/metadata/build-dashboard-metadata";
import type { Metadata } from "next";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ userId: string }>;
}): Promise<Metadata> {
  const { userId } = await params;
  return generateDashboardSectionMetadata(userId, "Visitor Profile");
}

export default async function VisitorDataPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  const { isMod, isVisitorOnly, loggedInUserId } = await getDashboardAuth(userId);
  const showParticipateCta =
    !isMod && isVisitorOnly && loggedInUserId === userId;

  return (
    <VisitorDataClient
      targetUserId={userId}
      loggedInUserId={loggedInUserId}
      isMod={isMod}
      showParticipateCta={showParticipateCta}
    />
  );
}
