export const inactiveUserIdsAfterCarryover = (
  previousUserIds: string[],
  keptUserIds: string[]
): string[] => {
  const kept = new Set(keptUserIds);
  return previousUserIds.filter((userId) => !kept.has(userId));
};
