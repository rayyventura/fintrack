// Drizzle table definitions. The SQL in /migrations is the source of truth for
// constraints and indexes; this file mirrors the columns for typed queries.
import {
  bigint,
  boolean,
  char,
  date,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const money = (name: string) => bigint(name, { mode: "number" });
const createdAt = () => timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow();

// ---------- Auth.js ----------
export const users = pgTable("users", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("email_verified", { withTimezone: true, mode: "date" }),
  image: text("image"),
});

export const authAccounts = pgTable(
  "auth_accounts",
  {
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<"oauth" | "oidc" | "email" | "webauthn">().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { withTimezone: true, mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { withTimezone: true, mode: "date" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

// ---------- App ----------
export const userSettings = pgTable("user_settings", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull().default("Europe/Lisbon"),
  locale: text("locale").notNull().default("pt-PT"),
  currency: char("currency", { length: 3 }).notNull().default("EUR"),
  guideDismissedAt: timestamp("guide_dismissed_at", { withTimezone: true, mode: "date" }),
  guideSkipped: text("guide_skipped").array().notNull().default(sql`'{}'::text[]`),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const ACCOUNT_TYPES = ["checking", "savings", "cash", "credit", "investment", "other"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const financialAccounts = pgTable("financial_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  type: text("type").$type<AccountType>().notNull(),
  currency: char("currency", { length: 3 }).notNull().default("EUR"),
  openingBalanceMinor: money("opening_balance_minor").notNull().default(0),
  openingDate: date("opening_date", { mode: "string" }),
  isArchived: boolean("is_archived").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const CATEGORY_KINDS = ["income", "expense", "both"] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  parentId: uuid("parent_id"),
  kind: text("kind").$type<CategoryKind>().notNull(),
  color: text("color"),
  isArchived: boolean("is_archived").notNull().default(false),
  createdAt: createdAt(),
});

export const MATCH_TYPES = ["contains", "equals", "starts_with", "regex"] as const;
export type MatchType = (typeof MATCH_TYPES)[number];
export const RULE_FIELDS = ["any", "description", "merchant"] as const;
export type RuleField = (typeof RULE_FIELDS)[number];

export const categorisationRules = pgTable("categorisation_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  field: text("field").$type<RuleField>().notNull().default("any"),
  matchType: text("match_type").$type<MatchType>().notNull(),
  matchValue: text("match_value").notNull(),
  categoryId: uuid("category_id").notNull(),
  setMerchant: text("set_merchant"),
  priority: integer("priority").notNull().default(100),
  isEnabled: boolean("is_enabled").notNull().default(true),
  createdAt: createdAt(),
});

export const merchantAliases = pgTable("merchant_aliases", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  matchType: text("match_type").$type<MatchType>().notNull(),
  pattern: text("pattern").notNull(),
  merchantName: text("merchant_name").notNull(),
  createdAt: createdAt(),
});

export const CADENCES = ["weekly", "monthly", "yearly"] as const;
export type Cadence = (typeof CADENCES)[number];

export const recurringSchedules = pgTable("recurring_schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  merchantKey: text("merchant_key"),
  accountId: uuid("account_id"),
  categoryId: uuid("category_id"),
  amountMinor: money("amount_minor").notNull(),
  currency: char("currency", { length: 3 }).notNull().default("EUR"),
  cadence: text("cadence").$type<Cadence>().notNull(),
  nextDueOn: date("next_due_on", { mode: "string" }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  autoPost: boolean("auto_post").notNull().default(false),
  lastPostedOn: date("last_posted_on", { mode: "string" }),
  createdAt: createdAt(),
});

export const recurringDismissals = pgTable(
  "recurring_dismissals",
  {
    userId: text("user_id").notNull(),
    merchantKey: text("merchant_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.merchantKey] })],
);

export const TX_TYPES = ["income", "expense", "transfer", "refund", "adjustment"] as const;
export type TxType = (typeof TX_TYPES)[number];
export const TX_STATUSES = ["pending", "booked", "cancelled"] as const;
export type TxStatus = (typeof TX_STATUSES)[number];
export type CategorySource = "manual" | "rule" | "suggestion" | "import";

export const transactions = pgTable("transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  accountId: uuid("account_id").notNull(),
  type: text("type").$type<TxType>().notNull(),
  amountMinor: money("amount_minor").notNull(),
  currency: char("currency", { length: 3 }).notNull(),
  occurredOn: date("occurred_on", { mode: "string" }).notNull(),
  bookedOn: date("booked_on", { mode: "string" }),
  status: text("status").$type<TxStatus>().notNull().default("booked"),
  description: text("description").notNull(),
  merchantName: text("merchant_name"),
  categoryId: uuid("category_id"),
  categorySource: text("category_source").$type<CategorySource>(),
  ruleId: uuid("rule_id"),
  notes: text("notes"),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  isManual: boolean("is_manual").notNull().default(true),
  transferGroupId: uuid("transfer_group_id"),
  refundOfId: uuid("refund_of_id"),
  recurringId: uuid("recurring_id"),
  importHash: text("import_hash"),
  providerTransactionId: text("provider_transaction_id"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const budgets = pgTable("budgets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  categoryId: uuid("category_id").notNull(),
  period: text("period").$type<"monthly">().notNull().default("monthly"),
  amountMinor: money("amount_minor").notNull(),
  alertThresholdPct: integer("alert_threshold_pct").notNull().default(80),
  startsOn: date("starts_on", { mode: "string" }).notNull(),
  endsOn: date("ends_on", { mode: "string" }),
  createdAt: createdAt(),
});

export const savingsGoals = pgTable("savings_goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  targetAmountMinor: money("target_amount_minor").notNull(),
  targetDate: date("target_date", { mode: "string" }),
  status: text("status").$type<"active" | "achieved" | "archived">().notNull().default("active"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const goalContributions = pgTable("goal_contributions", {
  id: uuid("id").primaryKey().defaultRandom(),
  goalId: uuid("goal_id").notNull(),
  userId: text("user_id").notNull(),
  amountMinor: money("amount_minor").notNull(),
  contributedOn: date("contributed_on", { mode: "string" }).notNull(),
  note: text("note"),
  createdAt: createdAt(),
});

export type Transaction = typeof transactions.$inferSelect;
export type FinancialAccount = typeof financialAccounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type CategorisationRule = typeof categorisationRules.$inferSelect;
export type MerchantAlias = typeof merchantAliases.$inferSelect;
export type Budget = typeof budgets.$inferSelect;
export type SavingsGoal = typeof savingsGoals.$inferSelect;
export type RecurringSchedule = typeof recurringSchedules.$inferSelect;

// ---------- Bank sync (Enable Banking) ----------
export const BANK_CONNECTION_STATUSES = ["pending", "active", "expired", "revoked", "replaced", "error"] as const;
export type BankConnectionStatus = (typeof BANK_CONNECTION_STATUSES)[number];

export const bankConnections = pgTable("bank_connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  provider: text("provider").notNull().default("enablebanking"),
  aspspName: text("aspsp_name").notNull(),
  aspspCountry: char("aspsp_country", { length: 2 }).notNull(),
  status: text("status").$type<BankConnectionStatus>().notNull().default("pending"),
  stateHash: text("state_hash"),
  sessionEnc: text("session_enc"),
  validUntil: timestamp("valid_until", { withTimezone: true, mode: "date" }),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true, mode: "date" }),
  lastError: text("last_error"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const bankAccounts = pgTable("bank_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  connectionId: uuid("connection_id").notNull(),
  identityHash: text("identity_hash").notNull(),
  accountUidEnc: text("account_uid_enc").notNull(),
  name: text("name"),
  ibanMasked: text("iban_masked"),
  currency: char("currency", { length: 3 }).notNull().default("EUR"),
  financialAccountId: uuid("financial_account_id"),
  syncFrom: date("sync_from", { mode: "string" }),
  syncedThrough: date("synced_through", { mode: "string" }),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true, mode: "date" }),
  lastError: text("last_error"),
  createdAt: createdAt(),
});

export type BankConnection = typeof bankConnections.$inferSelect;
export type BankAccount = typeof bankAccounts.$inferSelect;

// ---------- OAuth for the MCP connector ----------
export const oauthClients = pgTable("oauth_clients", {
  clientId: text("client_id").primaryKey(),
  clientName: text("client_name"),
  redirectUris: text("redirect_uris").array().notNull(),
  createdAt: createdAt(),
});

export const oauthCodes = pgTable("oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  clientId: text("client_id").notNull(),
  userId: text("user_id").notNull(),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  scope: text("scope"),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
});

export const oauthTokens = pgTable("oauth_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  kind: text("kind").$type<"access" | "refresh">().notNull(),
  grantId: uuid("grant_id").notNull(),
  clientId: text("client_id").notNull(),
  userId: text("user_id").notNull(),
  scope: text("scope"),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true, mode: "date" }),
  createdAt: createdAt(),
});
