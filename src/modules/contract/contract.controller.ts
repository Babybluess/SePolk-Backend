/**
 * Contract Controller
 * Exposes the smart contract scanning API endpoints.
 */
import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ContractService } from './contract.service';
import { ScanContractDto } from './dto/scan-contract.dto';
import { Public } from '../../common/decorators/public.decorator';
import { RiskLevel } from './entities/contract.entity';

@ApiTags('contracts')
@Controller('contract')
export class ContractController {
  constructor(private readonly contractService: ContractService) {}

  /**
   * POST /contract/scan
   * Initiates a new smart contract security audit.
   * The scan runs asynchronously — poll GET /contract/:id for results.
   */
  @Post('scan')
  @Public() // Allow unauthenticated access for demo; add @UseGuards for production
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) // 10 scans/minute per IP
  @ApiOperation({
    summary: 'Initiate smart contract security audit',
    description: 'Submits a Solidity contract for AI-powered vulnerability analysis. Returns immediately with a scan ID for polling.',
  })
  @ApiResponse({ status: 202, description: 'Scan accepted and queued' })
  @ApiResponse({ status: 400, description: 'Invalid request' })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded' })
  async initiateScan(@Body() dto: ScanContractDto) {
    return this.contractService.initiateScan(dto);
  }

  /**
   * GET /contract/:id
   * Retrieves the current status and results of a contract scan.
   */
  @Get(':id')
  @Public()
  @ApiOperation({
    summary: 'Get contract scan result',
    description: 'Polls for the result of a previously initiated contract scan.',
  })
  @ApiResponse({ status: 200, description: 'Scan result' })
  @ApiResponse({ status: 404, description: 'Scan not found' })
  async getScanResult(@Param('id', ParseUUIDPipe) id: string) {
    return this.contractService.getScanResult(id);
  }

  /**
   * GET /contract
   * Lists contract scans with pagination and filtering.
   */
  @Get()
  @Public()
  @ApiOperation({ summary: 'List contract scans' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiQuery({ name: 'chain', required: false, type: String, example: 'moonbeam' })
  @ApiQuery({ name: 'riskLevel', required: false, enum: RiskLevel })
  async listScans(
    @Query('page') page = 1,
    @Query('limit') limit = 20,
    @Query('chain') chain?: string,
    @Query('riskLevel') riskLevel?: RiskLevel,
  ) {
    return this.contractService.listScans(+page, +limit, chain, riskLevel);
  }
}
