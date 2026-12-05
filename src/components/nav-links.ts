import { ChartIcon, GearIcon, HomeIcon, ListIcon, PieIcon, RepeatIcon, TagIcon, TargetIcon, UploadIcon, WalletIcon } from "./icons";

export const primaryLinks = [
  { href: "/", label: "Home", Icon: HomeIcon },
  { href: "/transactions", label: "Transactions", Icon: ListIcon },
  { href: "/budgets", label: "Budgets", Icon: PieIcon },
  { href: "/reports", label: "Reports", Icon: ChartIcon },
];

export const moreLinks = [
  { href: "/accounts", label: "Accounts", Icon: WalletIcon },
  { href: "/goals", label: "Savings goals", Icon: TargetIcon },
  { href: "/recurring", label: "Recurring", Icon: RepeatIcon },
  { href: "/categories", label: "Categories & rules", Icon: TagIcon },
  { href: "/import", label: "Import & export", Icon: UploadIcon },
  { href: "/settings", label: "Settings", Icon: GearIcon },
];
