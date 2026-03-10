import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { BlockchainService } from '../blockchain/blockchain.service';
import { AiService } from '../ai/ai.service';
import { CONTRACT_SCAN_QUEUE } from '../contract/contract.service';
import { TOKEN_SCAN_QUEUE } from '../token/token.service';

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  version: string;
  services: {
    database: ServiceStatus;
    redis: ServiceStatus;
    blockchain: ServiceStatus;
    aiEngine: ServiceStatus;
    queues: {
      contractScan: QueueStatus;
      tokenScan: QueueStatus;
    };
  };
}

interface ServiceStatus {
  status: 'up' | 'down' | 'degraded';
  latencyMs?: number;
  details?: string;
}

interface QueueStatus {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
}

@Injectable()
export class HealthService {
  private readonly startTime = Date.now();

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectQueue(CONTRACT_SCAN_QUEUE)
    private readonly contractQueue: Queue,
    @InjectQueue(TOKEN_SCAN_QUEUE)
    private readonly tokenQueue: Queue,
    private readonly blockchain: BlockchainService,
    private readonly aiService: AiService,
  ) {}

  async check(): Promise<HealthStatus> {
    const [database, blockchain, aiEngine, contractScan, tokenScan] =
      await Promise.allSettled([
        this.checkDatabase(),
        this.checkBlockchain(),
        this.checkAiEngine(),
        this.checkQueue(this.contractQueue),
        this.checkQueue(this.tokenQueue),
      ]);

    const services = {
      database: database.status === 'fulfilled' ? database.value : { status: 'down' as const },
      redis: { status: 'up' as const }, // Redis health is implied by BullMQ working
      blockchain: blockchain.status === 'fulfilled' ? blockchain.value : { status: 'down' as const },
      aiEngine: aiEngine.status === 'fulfilled' ? aiEngine.value : { status: 'down' as const },
      queues: {
        contractScan: contractScan.status === 'fulfilled' ? contractScan.value : { waiting: 0, active: 0, completed: 0, failed: 0 },
        tokenScan: tokenScan.status === 'fulfilled' ? tokenScan.value : { waiting: 0, active: 0, completed: 0, failed: 0 },
      },
    };

    // Overall status determination
    const criticalServices = [services.database, services.blockchain];
    const isUnhealthy = criticalServices.some((s) => s.status === 'down');
    const isDegraded = criticalServices.some((s) => s.status === 'degraded') ||
      services.aiEngine.status === 'down';

    return {
      status: isUnhealthy ? 'unhealthy' : isDegraded ? 'degraded' : 'healthy',
      timestamp: new Date().toISOString(),
      uptime: Math.floor((Date.now() - this.startTime) / 1000),
      version: process.env.npm_package_version || '1.0.0',
      services,
    };
  }

  private async checkDatabase(): Promise<ServiceStatus> {
    const start = Date.now();
    try {
      await this.dataSource.query('SELECT 1');
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (error) {
      return { status: 'down', details: error.message };
    }
  }

  private async checkBlockchain(): Promise<ServiceStatus> {
    const connected = this.blockchain.getConnectionStatus();
    if (!connected) return { status: 'degraded', details: 'Not connected to Substrate node' };
    try {
      const info = await this.blockchain.getChainInfo();
      return { status: 'up', details: `${info.name} — ${info.peers} peers` };
    } catch {
      return { status: 'degraded' };
    }
  }

  private async checkAiEngine(): Promise<ServiceStatus> {
    const start = Date.now();
    try {
      const health = await this.aiService.checkHealth();
      if (health.status === 'unavailable') {
        return { status: 'down', details: 'AI engine unreachable' };
      }
      return { status: 'up', latencyMs: Date.now() - start, details: `v${health.version}` };
    } catch {
      return { status: 'down' };
    }
  }

  private async checkQueue(queue: Queue): Promise<QueueStatus> {
    const [waiting, active, completed, failed] = await Promise.all([
      queue.getWaitingCount(),
      queue.getActiveCount(),
      queue.getCompletedCount(),
      queue.getFailedCount(),
    ]);
    return { waiting, active, completed, failed };
  }
}
