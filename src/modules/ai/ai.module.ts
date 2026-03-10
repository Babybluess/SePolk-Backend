import { Module, Global } from '@nestjs/common';
import { AiService } from './ai.service';

@Global() // Make AiService available app-wide without re-importing
@Module({
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}
