import { and, eq, ne } from "drizzle-orm";
import { providerModels, providers, type Database } from "@gateway/db";
import { AnthropicAdapter, OpenAiAdapter, type DiscoveredModel } from "@gateway/provider-adapters";

export async function syncModels(db: Database, config: { openai?: OpenAiAdapter; anthropic?: AnthropicAdapter }) {
  const sources = await db.select().from(providers).where(eq(providers.isEnabled, true));
  for (const source of sources) {
    const adapter = source.kind === "openai" ? config.openai : config.anthropic;
    if (!adapter) continue;
    const models = await adapter.listModels();
    const now = new Date();
    for (const model of models) await upsertModel(db, source.id, model, now);
    await db.update(providerModels).set({ isStale: true, updatedAt: now }).where(and(eq(providerModels.providerId, source.id), ne(providerModels.lastSeenAt, now)));
  }
}

async function upsertModel(db: Database, providerId: string, model: DiscoveredModel, now: Date) {
  await db.insert(providerModels).values({
    providerId,
    upstreamId: model.upstreamId,
    gatewayId: model.gatewayId,
    displayName: model.displayName,
    supportsText: model.supportsText,
    supportsStreaming: model.supportsStreaming,
    supportsTools: model.supportsTools,
    supportsOpenAiProtocol: model.provider === "openai",
    supportsAnthropicProtocol: model.provider === "anthropic",
    isRoutable: model.supportsText && model.supportsStreaming,
    lastSeenAt: now,
  }).onConflictDoUpdate({
    target: [providerModels.providerId, providerModels.upstreamId],
    set: {
      displayName: model.displayName,
      supportsText: model.supportsText,
      supportsStreaming: model.supportsStreaming,
      supportsTools: model.supportsTools,
      isRoutable: model.supportsText && model.supportsStreaming,
      isStale: false,
      lastSeenAt: now,
      updatedAt: now,
    },
  });
}
