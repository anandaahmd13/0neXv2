import { z } from "zod";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(32)
  .regex(/^[a-z0-9_]+$/, "Gunakan huruf kecil, angka, atau underscore");

export const passwordSchema = z.string().min(10).max(128);

export const registerSchema = z.object({ username: usernameSchema, password: passwordSchema });
export const loginSchema = registerSchema;

export const packageSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  tokenQuota: z.string(),
  priceIdr: z.string(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
});

export const keyStatusSchema = z.enum(["active", "expired", "revoked"]);

export const createKeyGrantSchema = z.object({
  userId: z.string().uuid(),
  packageId: z.string().uuid(),
  label: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(4).max(500),
});

export const topUpGrantSchema = z.object({
  keyId: z.string().uuid(),
  packageId: z.string().uuid(),
  reason: z.string().trim().min(4).max(500),
});

export const reactivationGrantSchema = z.object({
  keyId: z.string().uuid(),
  durationMinutes: z.number().int().min(1).max(15).default(5),
  reason: z.string().trim().min(4).max(500),
});

export const openAiChatSchema = z.object({
  model: z.string().min(1),
  messages: z.array(z.record(z.unknown())).min(1),
  stream: z.boolean().optional().default(false),
  max_tokens: z.number().int().positive().max(128_000).optional(),
  max_completion_tokens: z.number().int().positive().max(128_000).optional(),
}).passthrough();

export const anthropicMessageSchema = z.object({
  model: z.string().min(1),
  max_tokens: z.number().int().positive().max(128_000),
  messages: z.array(z.record(z.unknown())).min(1),
  stream: z.boolean().optional().default(false),
}).passthrough();

export type LoginInput = z.infer<typeof loginSchema>;
export type PackageDto = z.infer<typeof packageSchema>;
export type KeyStatus = z.infer<typeof keyStatusSchema>;
