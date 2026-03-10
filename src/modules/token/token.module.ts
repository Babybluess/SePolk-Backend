import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { TokenController } from './token.controller';
import { TokenService } from './token.service';
import { TokenRepository } from './token.repository';
import { TokenEntity } from './entities/token.entity';
import { TOKEN_SCAN_QUEUE } from './token.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TokenEntity]),
    BullModule.registerQueue({ name: TOKEN_SCAN_QUEUE }),
  ],
  controllers: [TokenController],
  providers: [TokenService, TokenRepository],
  exports: [TokenService],
})
export class TokenModule {}
