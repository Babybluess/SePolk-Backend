/**
 * Queue Module
 * Registers BullMQ worker processors for contract and token scanning.
 */
import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ContractScanWorker } from './workers/contract-scan.worker';
import { TokenScanWorker } from './workers/token-scan.worker';
import { ContractModule } from '../contract/contract.module';
import { TokenModule } from '../token/token.module';
import { AlertModule } from '../alerts/alert.module';
import { CONTRACT_SCAN_QUEUE } from '../contract/contract.service';
import { TOKEN_SCAN_QUEUE } from '../token/token.service';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: CONTRACT_SCAN_QUEUE },
      { name: TOKEN_SCAN_QUEUE },
    ),
    ContractModule,
    TokenModule,
    AlertModule,
  ],
  providers: [ContractScanWorker, TokenScanWorker],
})
export class QueueModule {}
