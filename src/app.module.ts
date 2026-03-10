/**
 * Root Application Module
 * Wires together all feature modules, global config, DB, Redis, and queue.
 */
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ThrottlerModule } from '@nestjs/throttler';
import { WinstonModule } from 'nest-winston';
import * as winston from 'winston';

import { ContractModule } from './modules/contract/contract.module';
import { TokenModule } from './modules/token/token.module';
import { AlertModule } from './modules/alerts/alert.module';
import { BlockchainModule } from './modules/blockchain/blockchain.module';
import { AiModule } from './modules/ai/ai.module';
import { QueueModule } from './modules/queue/queue.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';
import { databaseConfig } from './common/config/database.config';
import { appConfig } from './common/config/app.config';

@Module({
  imports: [
    // ── Config ──────────────────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      load: [appConfig, databaseConfig],
      cache: true,
    }),

    // ── Winston Logger ───────────────────────────────────────────
    WinstonModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        transports: [
          // Console transport with color coding
          new winston.transports.Console({
            format: winston.format.combine(
              winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
              winston.format.colorize({ all: true }),
              winston.format.printf(({ timestamp, level, message, context, ...meta }) => {
                const ctx = context ? `[${context}]` : '';
                const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
                return `${timestamp} ${level} ${ctx} ${message}${metaStr}`;
              }),
            ),
          }),
          // File transport for persistent logs
          new winston.transports.File({
            filename: config.get('LOG_FILE_PATH', './logs/app.log'),
            format: winston.format.combine(
              winston.format.timestamp(),
              winston.format.json(),
            ),
            maxsize: 10 * 1024 * 1024, // 10MB
            maxFiles: 5,
          }),
          // Separate error log file
          new winston.transports.File({
            filename: './logs/error.log',
            level: 'error',
            format: winston.format.combine(
              winston.format.timestamp(),
              winston.format.json(),
            ),
          }),
        ],
        level: config.get('LOG_LEVEL', 'debug'),
      }),
    }),

    // ── Database ────────────────────────────────────────────────
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.get<string>('DATABASE_URL'),
        host: config.get('DATABASE_HOST'),
        port: config.get<number>('DATABASE_PORT'),
        username: config.get('DATABASE_USER'),
        password: config.get('DATABASE_PASSWORD'),
        database: config.get('DATABASE_NAME'),
        // Auto-load all entity files
        autoLoadEntities: true,
        // NEVER use synchronize: true in production
        synchronize: config.get('NODE_ENV') === 'development',
        logging: config.get('DATABASE_LOGGING') === 'true',
        ssl: config.get('NODE_ENV') === 'production'
          ? { rejectUnauthorized: false }
          : false,
        // Connection pool settings
        extra: {
          max: 20,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 2000,
        },
      }),
    }),

    // ── Redis / BullMQ ───────────────────────────────────────────
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get('REDIS_HOST', 'localhost'),
          port: config.get<number>('REDIS_PORT', 6379),
          password: config.get('REDIS_PASSWORD') || undefined,
          maxRetriesPerRequest: null, // Required for BullMQ
        },
        defaultJobOptions: {
          attempts: config.get<number>('QUEUE_MAX_RETRIES', 3),
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 50 },
        },
      }),
    }),

    // ── Rate Limiting ────────────────────────────────────────────
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          name: 'short',
          ttl: 1000,
          limit: 10,
        },
        {
          name: 'medium',
          ttl: config.get<number>('API_RATE_LIMIT_TTL', 60) * 1000,
          limit: config.get<number>('API_RATE_LIMIT_MAX', 100),
        },
      ],
    }),

    // ── Feature Modules ──────────────────────────────────────────
    AuthModule,
    ContractModule,
    TokenModule,
    AlertModule,
    BlockchainModule,
    AiModule,
    QueueModule,
    HealthModule,
  ],
})
export class AppModule {}
