import { BankIcon, ChartIcon, GearIcon, HomeIcon, ListIcon, PieIcon, RepeatIcon, TagIcon, TargetIcon, UploadIcon, WalletIcon } from "./icons";

/** Label keys point into the `nav` section of the messages. */
export const primaryLinks = [
  { href: "/", key: "home", Icon: HomeIcon },
  { href: "/transactions", key: "transactions", Icon: ListIcon },
  { href: "/budgets", key: "budgets", Icon: PieIcon },
  { href: "/reports", key: "reports", Icon: ChartIcon },
] as const;

export const moreLinks = [
  { href: "/accounts", key: "accounts", Icon: WalletIcon },
  { href: "/goals", key: "goals", Icon: TargetIcon },
  { href: "/recurring", key: "recurring", Icon: RepeatIcon },
  { href: "/categories", key: "categories", Icon: TagIcon },
  { href: "/bank", key: "bank", Icon: BankIcon },
  { href: "/import", key: "import", Icon: UploadIcon },
  { href: "/settings", key: "settings", Icon: GearIcon },
] as const;
