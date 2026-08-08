import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

export type ProviderName = "openai" | "anthropic";

export interface DiscoveredModel {
  provider: ProviderName;
  upstreamId: string;
  gatewayId: string;
  displayName: string;
  supportsText: boolean;
  supportsStreaming: boolean;
  supportsTools: boolean;
}

export class OpenAiAdapter {
  readonly client: OpenAI;

  constructor(apiKey: string, baseURL?: string) {
    this.client = new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) });
  }

  async listModels(): Promise<DiscoveredModel[]> {
    const page = await this.client.models.list();
    return page.data.map((model) => ({
      provider: "openai",
      upstreamId: model.id,
      gatewayId: model.id,
      displayName: model.id,
      supportsText: /gpt|o\d|chat/i.test(model.id),
      supportsStreaming: /gpt|o\d|chat/i.test(model.id),
      supportsTools: /gpt|o\d|chat/i.test(model.id),
    }));
  }

  createChat(body: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming) {
    return this.client.chat.completions.create(body);
  }

  createChatStream(body: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming) {
    return this.client.chat.completions.create(body);
  }
}

export class AnthropicAdapter {
  readonly client: Anthropic;

  constructor(apiKey: string, baseURL?: string) {
    this.client = new Anthropic({ apiKey, ...(baseURL ? { baseURL } : {}) });
  }

  async listModels(): Promise<DiscoveredModel[]> {
    const models: DiscoveredModel[] = [];
    for await (const model of this.client.models.list()) {
      models.push({
        provider: "anthropic",
        upstreamId: model.id,
        gatewayId: model.id,
        displayName: model.display_name,
        supportsText: true,
        supportsStreaming: true,
        supportsTools: true,
      });
    }
    return models;
  }

  countTokens(body: Anthropic.Messages.MessageCountTokensParams) {
    return this.client.messages.countTokens(body);
  }

  createMessage(body: Anthropic.Messages.MessageCreateParamsNonStreaming) {
    return this.client.messages.create(body);
  }

  createMessageStream(body: Anthropic.Messages.MessageCreateParamsStreaming) {
    return this.client.messages.stream(body);
  }
}
