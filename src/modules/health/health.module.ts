import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { CONTRACT_SCAN_QUEUE } from '../contract/contract.service';
import { TOKEN_SCAN_QUEUE } from '../token/token.service';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: CONTRACT_SCAN_QUEUE },
      { name: TOKEN_SCAN_QUEUE },
    ),
  ],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
