import { createHash } from "node:crypto";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { hashOpaqueToken } from "@gateway/auth";
import { loginSchema, registerSchema } from "@gateway/contracts";
import {
  apiKeys, auditLogs, createDatabase, dailyUsageRollups, packages, providerModels,
  quotaAccounts, usageRequests, users,
} from "@gateway/db";
import { AnthropicAdapter, OpenAiAdapter } from "@gateway/provider-adapters";
import type { Environment } from "@gateway/config";
import { AuthService } from "./modules/auth/auth.service.js";
import { QuotaService } from "./modules/quota/quota.service.js";

const SESSION_COOKIE = "relay_session";

declare module "fastify" {
  interface FastifyRequest {
    authUser?: { userId: string; username: string; role: "member" | "admin"; mustChangePassword: boolean };
    gatewayKey?: { id: string; userId: string };
  }
}

export function buildApp(env: Environment) {
  const app = Fastify({ logger: { redact: ["req.headers.authorization", "req.headers.x-api-key", "req.body.password"] }, trustProxy: true });
  const { db, client } = createDatabase(env.DATABASE_URL);
  const auth = new AuthService(db, env.SESSION_SECRET);
  const quota = new QuotaService(db);
  const openai = env.OPENAI_API_KEY ? new OpenAiAdapter(env.OPENAI_API_KEY, env.OPENAI_BASE_URL) : null;
  const anthropic = env.ANTHROPIC_API_KEY ? new AnthropicAdapter(env.ANTHROPIC_API_KEY, env.ANTHROPIC_BASE_URL) : null;

  app.register(cookie, { secret: env.SESSION_SECRET, hook: "onRequest" });
  app.register(cors, { origin: env.WEB_ORIGIN, credentials: true });
  app.register(helmet, { contentSecurityPolicy: false });
  app.register(rateLimit, { max: 240, timeWindow: "1 minute" });

  app.addHook("onClose", async () => client.end());

  const requireUser = async (request: FastifyRequest, reply: FastifyReply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return reply.code(401).send({ error: { code: "unauthorized", message: "Silakan login" } });
    const session = await auth.authenticate(token);
    if (!session) return reply.code(401).send({ error: { code: "unauthorized", message: "Sesi tidak valid" } });
    request.authUser = { userId: session.userId, username: session.username, role: session.role, mustChangePassword: session.mustChangePassword };
  };

  const requireAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    await requireUser(request, reply);
    if (reply.sent) return;
    if (request.authUser?.role !== "admin") return reply.code(403).send({ error: { code: "forbidden", message: "Akses admin diperlukan" } });
  };

  const requireGatewayKey = async (request: FastifyRequest, reply: FastifyReply) => {
    const bearer = request.headers.authorization?.replace(/^Bearer\s+/i, "");
    const token = bearer || (request.headers["x-api-key"] as string | undefined);
    if (!token) return reply.code(401).send({ error: { code: "invalid_api_key", message: "API key diperlukan" } });
    const digest = hashOpaqueToken(token, env.API_KEY_HASH_SECRET);
    const [key] = await db.select().from(apiKeys).where(and(eq(apiKeys.digest, digest), eq(apiKeys.status, "active"), gt(apiKeys.expiresAt, new Date()))).limit(1);
    if (!key) return reply.code(401).send({ error: { code: "invalid_or_expired_api_key", message: "API key tidak valid atau sudah kedaluwarsa" } });
    request.gatewayKey = { id: key.id, userId: key.userId };
  };

  app.get("/health/live", async () => ({ status: "ok" }));
  app.get("/health/ready", async (_request, reply) => {
    try { await db.execute(sql`select 1`); return { status: "ready" }; }
    catch { return reply.code(503).send({ status: "not_ready" }); }
  });

  app.post("/api/auth/register", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (request, reply) => {
    const input = registerSchema.parse(request.body);
    try {
      await auth.register(input.username, input.password);
      const result = await auth.login(input.username, input.password, request.headers["user-agent"]);
      reply.setCookie(SESSION_COOKIE, result.token, { httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 7 * 24 * 3600 });
      return reply.code(201).send({ user: result.user });
    } catch {
      return reply.code(409).send({ error: { code: "username_unavailable", message: "Username tidak tersedia" } });
    }
  });

  app.post("/api/auth/login", { config: { rateLimit: { max: 8, timeWindow: "5 minutes" } } }, async (request, reply) => {
    const input = loginSchema.parse(request.body);
    try {
      const result = await auth.login(input.username, input.password, request.headers["user-agent"]);
      reply.setCookie(SESSION_COOKIE, result.token, { httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 7 * 24 * 3600 });
      return { user: result.user };
    } catch {
      return reply.code(401).send({ error: { code: "invalid_credentials", message: "Username atau password salah" } });
    }
  });

  app.post("/api/auth/logout", { preHandler: requireUser }, async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await auth.logout(token);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.code(204).send();
  });

  app.get("/api/auth/session", { preHandler: requireUser }, async (request) => ({ user: request.authUser }));

  app.get("/api/catalog/packages", async () => {
    const rows = await db.select().from(packages).where(eq(packages.isActive, true)).orderBy(asc(packages.sortOrder));
    return { data: rows.map((p) => ({ ...p, tokenQuota: p.tokenQuota.toString(), priceIdr: p.priceIdr.toString() })) };
  });

  app.get("/api/public/aggregate-stats", async () => {
    const [row] = await db.select({ requests: sql<bigint>`coalesce(sum(${dailyUsageRollups.requests}), 0)`, tokens: sql<bigint>`coalesce(sum(${dailyUsageRollups.tokens}), 0)` }).from(dailyUsageRollups);
    return { totalRequests: String(row?.requests ?? 0), totalTokens: String(row?.tokens ?? 0) };
  });

  app.get("/api/me/stats", { preHandler: requireUser }, async (request) => {
    const userId = request.authUser!.userId;
    const keys = await db.select({ id: apiKeys.id, label: apiKeys.label, prefix: apiKeys.prefix, lastFour: apiKeys.lastFour, status: apiKeys.status, expiresAt: apiKeys.expiresAt, granted: quotaAccounts.granted, consumed: quotaAccounts.consumed, reserved: quotaAccounts.reserved }).from(apiKeys).innerJoin(quotaAccounts, eq(apiKeys.id, quotaAccounts.keyId)).where(eq(apiKeys.userId, userId)).orderBy(desc(apiKeys.createdAt));
    return { keys: keys.map((key) => ({ ...key, granted: key.granted.toString(), consumed: key.consumed.toString(), reserved: key.reserved.toString(), remaining: (key.granted - key.consumed - key.reserved).toString() })) };
  });

  app.get("/api/me/leaderboard", { preHandler: requireUser }, async () => {
    const rows = await db.select({ username: users.username, displayName: users.displayName, tokens: sql<bigint>`coalesce(sum(${dailyUsageRollups.tokens}), 0)` }).from(users).leftJoin(dailyUsageRollups, eq(users.id, dailyUsageRollups.userId)).where(and(eq(users.leaderboardVisible, true), eq(users.status, "active"), eq(users.role, "member"))).groupBy(users.id).orderBy(desc(sql`coalesce(sum(${dailyUsageRollups.tokens}), 0)`)).limit(100);
    return { data: rows.map((row, index) => ({ rank: index + 1, handle: row.displayName ?? row.username, tokens: row.tokens.toString() })) };
  });

  app.get("/api/me/usage", { preHandler: requireUser }, async (request) => {
    const rows = await db.select({ id: usageRequests.id, provider: usageRequests.provider, model: usageRequests.model, statusCode: usageRequests.statusCode, inputTokens: usageRequests.inputTokens, outputTokens: usageRequests.outputTokens, latencyMs: usageRequests.latencyMs, streamed: usageRequests.streamed, createdAt: usageRequests.createdAt }).from(usageRequests).innerJoin(apiKeys, eq(usageRequests.keyId, apiKeys.id)).where(eq(apiKeys.userId, request.authUser!.userId)).orderBy(desc(usageRequests.createdAt)).limit(100);
    return { data: rows.map((row) => ({ ...row, inputTokens: row.inputTokens.toString(), outputTokens: row.outputTokens.toString() })) };
  });

  app.get("/api/admin/packages", { preHandler: requireAdmin }, async () => ({ data: await db.select().from(packages).orderBy(asc(packages.sortOrder)) }));
  app.patch("/api/admin/packages/:id", { preHandler: requireAdmin }, async (request) => {
    const params = request.params as { id: string };
    const body = request.body as Partial<{ name: string; priceIdr: string; tokenQuota: string; isActive: boolean; sortOrder: number }>;
    const [updated] = await db.update(packages).set({
      ...(body.name !== undefined && { name: body.name }),
      ...(body.priceIdr !== undefined && { priceIdr: BigInt(body.priceIdr) }),
      ...(body.tokenQuota !== undefined && { tokenQuota: BigInt(body.tokenQuota) }),
      ...(body.isActive !== undefined && { isActive: body.isActive }),
      ...(body.sortOrder !== undefined && { sortOrder: body.sortOrder }),
      updatedAt: new Date(),
    }).where(eq(packages.id, params.id)).returning();
    await db.insert(auditLogs).values({ actorId: request.authUser!.userId, action: "package.updated", targetType: "package", targetId: params.id, metadata: body });
    return { data: updated };
  });

  app.get("/v1/models", { preHandler: requireGatewayKey }, async () => {
    const models = await db.select().from(providerModels).where(and(eq(providerModels.isRoutable, true), eq(providerModels.supportsOpenAiProtocol, true), eq(providerModels.isStale, false)));
    return { object: "list", data: models.map((m) => ({ id: m.gatewayId, object: "model", created: Math.floor(m.createdAt.getTime() / 1000), owned_by: "0neX-API" })) };
  });

  app.get("/anthropic/v1/models", { preHandler: requireGatewayKey }, async () => {
    const models = await db.select().from(providerModels).where(and(eq(providerModels.isRoutable, true), eq(providerModels.supportsAnthropicProtocol, true), eq(providerModels.isStale, false)));
    return { data: models.map((m) => ({ id: m.gatewayId, type: "model", display_name: m.displayName ?? m.gatewayId, created_at: m.createdAt.toISOString() })), has_more: false, first_id: models[0]?.gatewayId ?? null, last_id: models.at(-1)?.gatewayId ?? null };
  });

  app.post("/v1/chat/completions", { preHandler: requireGatewayKey, bodyLimit: 2_000_000 }, async (request, reply) => {
    if (!openai) return reply.code(503).send({ error: { code: "provider_not_configured", message: "OpenAI provider belum dikonfigurasi" } });
    const body = request.body as Record<string, unknown> & { model: string; stream?: boolean; max_tokens?: number; max_completion_tokens?: number };
    const payload = body as Record<string, unknown>;
    const maxOutput = BigInt(body.max_completion_tokens ?? body.max_tokens ?? 4096);
    const estimatedInput = BigInt(Math.ceil(JSON.stringify(body).length / 3));
    const reservation = await quota.reserve(request.gatewayKey!.id, estimatedInput + maxOutput, createHash("sha256").update(JSON.stringify(body)).digest("hex"), request.headers["idempotency-key"] as string | undefined);
    const started = Date.now();
    try {
      if (body.stream) {
        const stream = await openai.createChatStream({ ...payload, stream: true, stream_options: { include_usage: true } } as never);
        reply.hijack();
        reply.raw.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" });
        let input = 0n; let output = 0n;
        for await (const chunk of stream) {
          if (chunk.usage) { input = BigInt(chunk.usage.prompt_tokens); output = BigInt(chunk.usage.completion_tokens); }
          reply.raw.write(`data: ${JSON.stringify(chunk)}\n\n`);
        }
        reply.raw.write("data: [DONE]\n\n"); reply.raw.end();
        await quota.finalize(reservation.id, input || estimatedInput, output);
        await db.insert(usageRequests).values({ reservationId: reservation.id, keyId: request.gatewayKey!.id, provider: "openai", protocol: "openai", model: body.model, statusCode: 200, inputTokens: input || estimatedInput, outputTokens: output, latencyMs: Date.now() - started, streamed: true });
        return;
      }
      const result = await openai.createChat({ ...payload, stream: false } as never);
      const input = BigInt(result.usage?.prompt_tokens ?? Number(estimatedInput));
      const output = BigInt(result.usage?.completion_tokens ?? 0);
      await quota.finalize(reservation.id, input, output, result.id);
      await db.insert(usageRequests).values({ reservationId: reservation.id, keyId: request.gatewayKey!.id, provider: "openai", protocol: "openai", model: body.model, statusCode: 200, inputTokens: input, outputTokens: output, latencyMs: Date.now() - started });
      return result;
    } catch (error) {
      await quota.release(reservation.id, "provider_error");
      request.log.error({ err: error }, "OpenAI gateway request failed");
      return reply.code(502).send({ error: { code: "upstream_error", message: "Provider upstream gagal memproses request" } });
    }
  });

  app.post("/anthropic/v1/messages/count_tokens", { preHandler: requireGatewayKey }, async (request, reply) => {
    if (!anthropic) return reply.code(503).send({ type: "error", error: { type: "api_error", message: "Anthropic provider belum dikonfigurasi" } });
    return anthropic.countTokens(request.body as never);
  });

  app.post("/anthropic/v1/messages", { preHandler: requireGatewayKey, bodyLimit: 2_000_000 }, async (request, reply) => {
    if (!anthropic) return reply.code(503).send({ type: "error", error: { type: "api_error", message: "Anthropic provider belum dikonfigurasi" } });
    const body = request.body as Record<string, unknown> & { model: string; stream?: boolean; max_tokens: number };
    const payload = body as Record<string, unknown>;
    const counted = await anthropic.countTokens(body as never);
    const reservation = await quota.reserve(request.gatewayKey!.id, BigInt(counted.input_tokens + body.max_tokens), createHash("sha256").update(JSON.stringify(body)).digest("hex"), request.headers["idempotency-key"] as string | undefined);
    const started = Date.now();
    try {
      if (body.stream) {
        const stream = anthropic.createMessageStream({ ...payload, stream: true } as never);
        reply.hijack();
        reply.raw.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" });
        for await (const event of stream) reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
        const message = await stream.finalMessage();
        reply.raw.end();
        await quota.finalize(reservation.id, BigInt(message.usage.input_tokens), BigInt(message.usage.output_tokens), message.id);
        await db.insert(usageRequests).values({ reservationId: reservation.id, keyId: request.gatewayKey!.id, provider: "anthropic", protocol: "anthropic", model: body.model, statusCode: 200, inputTokens: BigInt(message.usage.input_tokens), outputTokens: BigInt(message.usage.output_tokens), latencyMs: Date.now() - started, streamed: true });
        return;
      }
      const result = await anthropic.createMessage({ ...payload, stream: false } as never);
      await quota.finalize(reservation.id, BigInt(result.usage.input_tokens), BigInt(result.usage.output_tokens), result.id);
      await db.insert(usageRequests).values({ reservationId: reservation.id, keyId: request.gatewayKey!.id, provider: "anthropic", protocol: "anthropic", model: body.model, statusCode: 200, inputTokens: BigInt(result.usage.input_tokens), outputTokens: BigInt(result.usage.output_tokens), latencyMs: Date.now() - started });
      return result;
    } catch (error) {
      await quota.release(reservation.id, "provider_error");
      request.log.error({ err: error }, "Anthropic gateway request failed");
      return reply.code(502).send({ type: "error", error: { type: "api_error", message: "Provider upstream gagal memproses request" } });
    }
  });

  return app;
}
