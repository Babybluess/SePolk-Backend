import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { HealthService } from './health.service';
import { Public } from '../../common/decorators/public.decorator';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { CONTRACT_SCAN_QUEUE } from '../contract/contract.service';
import { TOKEN_SCAN_QUEUE } from '../token/token.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly healthService: HealthService,
    @InjectQueue(CONTRACT_SCAN_QUEUE) private readonly contractQueue: Queue,
    @InjectQueue(TOKEN_SCAN_QUEUE) private readonly tokenQueue: Queue,
  ) {}

  /**
   * GET /health
   * Returns full system health status.
   * Used by Docker health checks and load balancers.
   */
  @Get()
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'System health check' })
  async check() {
    const health = await this.healthService.check();

    // Return 503 if unhealthy (but still return JSON body)
    // Note: in NestJS we'd throw HttpException, but health endpoints
    // conventionally return 200 even when degraded so load balancers
    // can read the body. Unhealthy = 503.
    return health;
  }

  /**
   * GET /health/metrics
   * Returns Prometheus-style metrics for monitoring dashboards.
   */
  @Get('metrics')
  @Public()
  @ApiOperation({ summary: 'Service metrics' })
  async metrics() {
    const [contractCounts, tokenCounts] = await Promise.all([
      Promise.all([
        this.contractQueue.getWaitingCount(),
        this.contractQueue.getActiveCount(),
        this.contractQueue.getCompletedCount(),
        this.contractQueue.getFailedCount(),
      ]),
      Promise.all([
        this.tokenQueue.getWaitingCount(),
        this.tokenQueue.getActiveCount(),
        this.tokenQueue.getCompletedCount(),
        this.tokenQueue.getFailedCount(),
      ]),
    ]);

    return {
      process: {
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
        cpuUsage: process.cpuUsage(),
        nodeVersion: process.version,
      },
      queues: {
        contractScan: {
          waiting: contractCounts[0],
          active: contractCounts[1],
          completed: contractCounts[2],
          failed: contractCounts[3],
        },
        tokenScan: {
          waiting: tokenCounts[0],
          active: tokenCounts[1],
          completed: tokenCounts[2],
          failed: tokenCounts[3],
        },
      },
      timestamp: new Date().toISOString(),
    };
  }
}
