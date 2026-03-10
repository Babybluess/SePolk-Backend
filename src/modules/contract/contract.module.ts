import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ContractController } from './contract.controller';
import { ContractService } from './contract.service';
import { ContractRepository } from './contract.repository';
import { ContractEntity } from './entities/contract.entity';
import { CONTRACT_SCAN_QUEUE } from './contract.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ContractEntity]),
    BullModule.registerQueue({ name: CONTRACT_SCAN_QUEUE }),
  ],
  controllers: [ContractController],
  providers: [ContractService, ContractRepository],
  exports: [ContractService],
})
export class ContractModule {}
