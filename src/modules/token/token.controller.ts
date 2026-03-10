import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Query,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { TokenService } from './token.service';
import { ScanTokenDto } from './dto/scan-token.dto';
import { Public } from '../../common/decorators/public.decorator';

@ApiTags('tokens')
@Controller('token')
export class TokenController {
  constructor(private readonly tokenService: TokenService) {}

  /**
   * POST /token/scan
   * Initiates a token risk scan for the given address.
   */
  @Post('scan')
  @Public()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Initiate token risk scan',
    description:
      'Submits a token contract for AI-powered rug-pull and scam analysis. Returns immediately; poll GET /token/:address for results.',
  })
  @ApiResponse({ status: 202, description: 'Scan accepted and queued' })
  @ApiResponse({ status: 400, description: 'Invalid address format' })
  async initiateScan(@Body() dto: ScanTokenDto) {
    return this.tokenService.initiateScan(dto);
  }

  /**
   * GET /token/:address
   * Returns risk assessment for a token by its contract address.
   */
  @Get(':address')
  @Public()
  @ApiOperation({ summary: 'Get token risk result' })
  @ApiParam({ name: 'address', description: 'Token contract address (0x...)' })
  @ApiResponse({ status: 200, description: 'Token risk result' })
  @ApiResponse({ status: 404, description: 'Token not yet scanned' })
  async getScanResult(@Param('address') address: string) {
    return this.tokenService.getScanResult(address);
  }

  /**
   * GET /token
   * Lists completed token risk scans.
   */
  @Get()
  @Public()
  @ApiOperation({ summary: 'List token risk results' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'chain', required: false, type: String })
  async listResults(
    @Query('page') page = 1,
    @Query('limit') limit = 20,
    @Query('chain') chain?: string,
  ) {
    return this.tokenService.listResults(+page, +limit, chain);
  }
}
