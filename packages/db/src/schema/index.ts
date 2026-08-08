import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["member", "admin"]);
export const userStatus = pgEnum("user_status", ["active", "suspended"]);
export const keyStatus = pgEnum("key_status", ["active", "expired", "revoked"]);
export const ledgerType = pgEnum("ledger_type", ["grant", "topup", "reserve", "finalize", "release", "adjustment"]);
export const reservationStatus = pgEnum("reservation_status", ["reserved", "finalized", "released", "unknown_usage"]);
export const providerKind = pgEnum("provider_kind", ["openai", "anthropic"]);
export const protocolKind = pgEnum("protocol_kind", ["openai", "anthropic"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: varchar("username", { length: 32 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull().default("member"),
  status: userStatus("status").notNull().default("active"),
  displayName: varchar("display_name", { length: 64 }),
  leaderboardVisible: boolean("leaderboard_visible").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  ...timestamps,
}, (table) => [uniqueIndex("users_username_uq").on(table.username)]);

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  userAgent: text("user_agent"),
  ipHash: text("ip_hash"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("sessions_token_hash_uq").on(table.tokenHash), index("sessions_user_idx").on(table.userId)]);

export const packages = pgTable("packages", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: varchar("slug", { length: 40 }).notNull(),
  name: varchar("name", { length: 80 }).notNull(),
  tokenQuota: bigint("token_quota", { mode: "bigint" }).notNull(),
  priceIdr: bigint("price_idr", { mode: "bigint" }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  version: integer("version").notNull().default(1),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [uniqueIndex("packages_slug_uq").on(table.slug)]);

export const packageVersions = pgTable("package_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  packageId: uuid("package_id").notNull().references(() => packages.id),
  version: integer("version").notNull(),
  name: varchar("name", { length: 80 }).notNull(),
  tokenQuota: bigint("token_quota", { mode: "bigint" }).notNull(),
  priceIdr: bigint("price_idr", { mode: "bigint" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("package_versions_uq").on(table.packageId, table.version)]);

export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  label: varchar("label", { length: 64 }).notNull(),
  digest: text("digest").notNull(),
  prefix: varchar("prefix", { length: 24 }).notNull(),
  lastFour: varchar("last_four", { length: 4 }).notNull(),
  status: keyStatus("status").notNull().default("active"),
  activatedAt: timestamp("activated_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  uniqueIndex("api_keys_digest_uq").on(table.digest),
  uniqueIndex("api_keys_user_label_uq").on(table.userId, table.label),
  index("api_keys_user_idx").on(table.userId),
]);

export const keyReactivationGrants = pgTable("key_reactivation_grants", {
  id: uuid("id").primaryKey().defaultRandom(),
  keyId: uuid("key_id").notNull().references(() => apiKeys.id),
  grantedBy: uuid("granted_by").notNull().references(() => users.id),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("reactivation_key_idx").on(table.keyId, table.endsAt)]);

export const keyLifecycleEvents = pgTable("key_lifecycle_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  keyId: uuid("key_id").notNull().references(() => apiKeys.id),
  actorId: uuid("actor_id").references(() => users.id),
  event: varchar("event", { length: 48 }).notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const quotaAccounts = pgTable("quota_accounts", {
  keyId: uuid("key_id").primaryKey().references(() => apiKeys.id, { onDelete: "cascade" }),
  granted: bigint("granted", { mode: "bigint" }).notNull().default(sql`0`),
  consumed: bigint("consumed", { mode: "bigint" }).notNull().default(sql`0`),
  reserved: bigint("reserved", { mode: "bigint" }).notNull().default(sql`0`),
  version: integer("version").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const usageReservations = pgTable("usage_reservations", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestId: uuid("request_id").notNull().defaultRandom(),
  keyId: uuid("key_id").notNull().references(() => apiKeys.id),
  idempotencyKey: varchar("idempotency_key", { length: 128 }),
  requestHash: text("request_hash"),
  reservedTokens: bigint("reserved_tokens", { mode: "bigint" }).notNull(),
  inputTokens: bigint("input_tokens", { mode: "bigint" }),
  outputTokens: bigint("output_tokens", { mode: "bigint" }),
  status: reservationStatus("status").notNull().default("reserved"),
  providerRequestId: text("provider_request_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
}, (table) => [
  uniqueIndex("usage_request_id_uq").on(table.requestId),
  uniqueIndex("usage_key_idempotency_uq").on(table.keyId, table.idempotencyKey).where(sql`${table.idempotencyKey} is not null`),
  index("usage_reservation_sweeper_idx").on(table.status, table.createdAt),
]);

export const quotaLedger = pgTable("quota_ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  keyId: uuid("key_id").notNull().references(() => apiKeys.id),
  reservationId: uuid("reservation_id").references(() => usageReservations.id),
  type: ledgerType("type").notNull(),
  amount: bigint("amount", { mode: "bigint" }).notNull(),
  balanceAfter: bigint("balance_after", { mode: "bigint" }).notNull(),
  actorId: uuid("actor_id").references(() => users.id),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("quota_ledger_key_idx").on(table.keyId, table.createdAt)]);

export const usageRequests = pgTable("usage_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  reservationId: uuid("reservation_id").notNull().references(() => usageReservations.id),
  keyId: uuid("key_id").notNull().references(() => apiKeys.id),
  provider: providerKind("provider").notNull(),
  protocol: protocolKind("protocol").notNull(),
  model: varchar("model", { length: 160 }).notNull(),
  statusCode: integer("status_code").notNull(),
  inputTokens: bigint("input_tokens", { mode: "bigint" }).notNull().default(sql`0`),
  outputTokens: bigint("output_tokens", { mode: "bigint" }).notNull().default(sql`0`),
  latencyMs: integer("latency_ms").notNull(),
  streamed: boolean("streamed").notNull().default(false),
  upstreamCostMicrousd: bigint("upstream_cost_microusd", { mode: "bigint" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("usage_requests_key_created_idx").on(table.keyId, table.createdAt)]);

export const providers = pgTable("providers", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: providerKind("kind").notNull(),
  name: varchar("name", { length: 80 }).notNull(),
  baseUrl: text("base_url").notNull(),
  encryptedCredential: text("encrypted_credential"),
  isEnabled: boolean("is_enabled").notNull().default(true),
  ...timestamps,
}, (table) => [uniqueIndex("provider_name_uq").on(table.name)]);

export const providerModels = pgTable("provider_models", {
  id: uuid("id").primaryKey().defaultRandom(),
  providerId: uuid("provider_id").notNull().references(() => providers.id),
  upstreamId: varchar("upstream_id", { length: 200 }).notNull(),
  gatewayId: varchar("gateway_id", { length: 200 }).notNull(),
  displayName: varchar("display_name", { length: 200 }),
  supportsText: boolean("supports_text").notNull().default(false),
  supportsStreaming: boolean("supports_streaming").notNull().default(false),
  supportsTools: boolean("supports_tools").notNull().default(false),
  supportsOpenAiProtocol: boolean("supports_openai_protocol").notNull().default(false),
  supportsAnthropicProtocol: boolean("supports_anthropic_protocol").notNull().default(false),
  isRoutable: boolean("is_routable").notNull().default(false),
  isStale: boolean("is_stale").notNull().default(false),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  ...timestamps,
}, (table) => [uniqueIndex("provider_model_uq").on(table.providerId, table.upstreamId), uniqueIndex("gateway_model_uq").on(table.gatewayId)]);

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  actorId: uuid("actor_id").references(() => users.id),
  action: varchar("action", { length: 96 }).notNull(),
  targetType: varchar("target_type", { length: 48 }).notNull(),
  targetId: uuid("target_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("audit_created_idx").on(table.createdAt)]);

export const dailyUsageRollups = pgTable("daily_usage_rollups", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id),
  day: timestamp("day", { withTimezone: true }).notNull(),
  requests: bigint("requests", { mode: "bigint" }).notNull().default(sql`0`),
  tokens: bigint("tokens", { mode: "bigint" }).notNull().default(sql`0`),
}, (table) => [uniqueIndex("daily_rollup_user_day_uq").on(table.userId, table.day)]);
