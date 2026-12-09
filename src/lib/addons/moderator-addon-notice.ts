export type ModeratorAddonNotice = {
  userId: string;
  userName: string;
  email: string;
  lines: Array<{ label: string; quantity: number; unitPrice: number }>;
  totalLabel: string;
  reviewUrl: string;
};
