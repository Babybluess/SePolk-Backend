import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AlertService } from './alert.service';
import { AlertSeverity, AlertType } from './entities/alert.entity';
import { Public } from '../../common/decorators/public.decorator';

@ApiTags('alerts')
@Controller('alerts')
export class AlertController {
  constructor(private readonly alertService: AlertService) {}

  /** GET /alerts — Live security alerts feed */
  @Get()
  @Public()
  @ApiOperation({ summary: 'Get security alerts feed' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'severity', required: false, enum: AlertSeverity })
  @ApiQuery({ name: 'type', required: false, enum: AlertType })
  @ApiQuery({ name: 'chain', required: false })
  async findAll(
    @Query('page') page = 1,
    @Query('limit') limit = 50,
    @Query('severity') severity?: AlertSeverity,
    @Query('type') type?: AlertType,
    @Query('chain') chain?: string,
  ) {
    return this.alertService.findAll(+page, +limit, severity, type, chain);
  }

  /** GET /alerts/stats — Severity breakdown */
  @Get('stats')
  @Public()
  @ApiOperation({ summary: 'Get alert severity statistics' })
  async getStats() {
    return this.alertService.getStats();
  }

  /** GET /alerts/:id */
  @Get(':id')
  @Public()
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.alertService.findById(id);
  }

  /** PATCH /alerts/:id/acknowledge */
  @Patch(':id/acknowledge')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Acknowledge an alert' })
  async acknowledge(@Param('id', ParseUUIDPipe) id: string) {
    return this.alertService.acknowledge(id);
  }
}
