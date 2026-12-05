import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const EnvSchema = z
  .object({
    EXPO_PUBLIC_API_MODE: z.enum(['mock', 'remote']).default('mock'),
    EXPO_PUBLIC_API_URL: z
      .union([z.literal(''), z.url()])
      .optional()
      .transform((value) => (value ? value : undefined)),
    EXPO_PUBLIC_DEMO_EMPTY_NEARBY: booleanString,
  })
  .refine((env) => env.EXPO_PUBLIC_API_MODE !== 'remote' || env.EXPO_PUBLIC_API_URL, {
    message: 'EXPO_PUBLIC_API_URL is required when EXPO_PUBLIC_API_MODE=remote',
    path: ['EXPO_PUBLIC_API_URL'],
  });

export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = EnvSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid app environment: ${z.prettifyError(result.error)}`);
  }
  return result.data;
}

// Expo only inlines EXPO_PUBLIC_* values when they are referenced statically like this.
export const env: Env = parseEnv({
  EXPO_PUBLIC_API_MODE: process.env.EXPO_PUBLIC_API_MODE,
  EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
  EXPO_PUBLIC_DEMO_EMPTY_NEARBY: process.env.EXPO_PUBLIC_DEMO_EMPTY_NEARBY,
});
