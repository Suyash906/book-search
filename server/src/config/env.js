'use strict';

const { z } = require('zod');

const emptyToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const intFromEnv = (def, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) =>
  z.preprocess(emptyToUndefined, z.coerce.number().int().min(min).max(max).default(def));

const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

/** Parse TRUST_PROXY: "true"/"false", a hop count, or a string (e.g. "loopback, 10.0.0.0/8"). */
function parseTrustProxy(raw) {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

const envSchema = z.object({
  NODE_ENV: z.preprocess(emptyToUndefined, z.enum(['development', 'production', 'test']).default('development')),
  PORT: intFromEnv(3002, { min: 1, max: 65535 }),
  MONGO_URI: z
    .string({ error: 'MONGO_URI is required' })
    .trim()
    .min(1, 'MONGO_URI is required')
    .regex(/^mongodb(\+srv)?:\/\//, 'MONGO_URI must start with mongodb:// or mongodb+srv://'),
  MONGO_READ_PREFERENCE: z.preprocess(
    emptyToUndefined,
    z
      .enum(['primary', 'primaryPreferred', 'secondary', 'secondaryPreferred', 'nearest'])
      .default('secondaryPreferred'),
  ),
  // Explicit allow-list of http(s) origins; a wildcard ("*") is deliberately not supported.
  CORS_ORIGINS: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .default('http://localhost:5173')
      .refine(
        (v) =>
          v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .every((o) => /^https?:\/\/[^\s/*]+$/.test(o)),
        'CORS_ORIGINS must be a comma-separated list of http(s) origins (no "*", paths or trailing slashes)',
      ),
  ),
  API_KEY: optionalString,
  REDIS_URL: optionalString,
  CACHE_TTL_SECONDS: intFromEnv(60, { min: 0, max: 86400 }),
  LOG_LEVEL: z.preprocess(
    emptyToUndefined,
    z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  ),
  RATE_LIMIT_WINDOW_MS: intFromEnv(60000, { min: 1000 }),
  RATE_LIMIT_MAX: intFromEnv(120, { min: 1 }),
  TRUST_PROXY: z.preprocess(emptyToUndefined, z.string().default('1')),
});

/**
 * Validate environment variables and return a frozen config object.
 * Throws an Error listing every problem so startup fails fast and clearly.
 */
function loadConfig(env = process.env) {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const details = result.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
    const err = new Error(`Invalid environment configuration:\n${details}`);
    err.code = 'CONFIG_INVALID';
    throw err;
  }
  const e = result.data;
  return Object.freeze({
    nodeEnv: e.NODE_ENV,
    isProduction: e.NODE_ENV === 'production',
    port: e.PORT,
    mongoUri: e.MONGO_URI,
    mongoReadPreference: e.MONGO_READ_PREFERENCE,
    corsOrigins: Object.freeze(
      e.CORS_ORIGINS.split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
    apiKey: e.API_KEY,
    redisUrl: e.REDIS_URL,
    cacheTtlSeconds: e.CACHE_TTL_SECONDS,
    logLevel: e.LOG_LEVEL,
    rateLimitWindowMs: e.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: e.RATE_LIMIT_MAX,
    trustProxy: parseTrustProxy(e.TRUST_PROXY),
  });
}

module.exports = { loadConfig };
