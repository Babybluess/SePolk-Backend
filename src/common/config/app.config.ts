import { registerAs } from '@nestjs/config';

export const appConfig = registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  apiPrefix: process.env.API_PREFIX || 'api/v1',
  jwtSecret: process.env.JWT_SECRET || 'fallback-secret-change-in-prod',
  jwtExpiration: process.env.JWT_EXPIRATION || '24h',
  aiEngineUrl: process.env.AI_ENGINE_URL || 'http://localhost:8000',
  aiEngineApiKey: process.env.AI_ENGINE_API_KEY || '',
  aiEngineTimeout: parseInt(process.env.AI_ENGINE_TIMEOUT || '30000', 10),
  polkadotRpcUrl: process.env.POLKADOT_RPC_URL || 'wss://rpc.polkadot.io',
  servicePrivateKey: process.env.SERVICE_PRIVATE_KEY || '//Alice',
  serviceAccountAddress: process.env.SERVICE_ACCOUNT_ADDRESS || '',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  rateLimitTtl: parseInt(process.env.API_RATE_LIMIT_TTL || '60', 10),
  rateLimitMax: parseInt(process.env.API_RATE_LIMIT_MAX || '100', 10),
  logLevel: process.env.LOG_LEVEL || 'debug',
}));
