/**
 * Token Risk Service
 * Handles token risk scanning workflow:
 * 1. Receive token address
 * 2. Check cache (recently scanned?)
 * 3. Enqueue scan job
 * 4. Worker fetches on-chain data + calls AI
 * 5. Store results + submit to blockchain
 */
import {
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import { TokenRepository } from './token.repository';
import { BlockchainService } from '../blockchain/blockchain.service';
import { ScanTokenDto } from './dto/scan-token.dto';
import { TokenEntity, TokenScanStatus } from './entities/token.entity';

export const TOKEN_SCAN_QUEUE = 'token-scan';

export interface ScanTokenResponse {
  address: string;
  status: TokenScanStatus;
  message: string;
  estimatedTimeSeconds: number;
}

export interface TokenRiskResult {
  token: string;
  chain: string;
  riskScore: number;
  rugPullProbability: number;
  liquiditySafety: number;
  isHoneypot: boolean;
  isMintable: boolean;
  isRenounced: boolean;
  buyTax: number;
  sellTax: number;
  top10HoldingsPct: number;
  status: TokenScanStatus;
}

@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);

  // Cache TTL: don't re-scan tokens within 1 hour unless forced
  private readonly CACHE_TTL_SECONDS = 3600;

  constructor(
    private readonly tokenRepo: TokenRepository,
    private readonly blockchain: BlockchainService,
    @InjectQueue(TOKEN_SCAN_QUEUE)
    private readonly tokenQueue: Queue,
    private readonly config: ConfigService,
  ) {}

  async initiateScan(dto: ScanTokenDto): Promise<ScanTokenResponse> {
    const address = dto.address.toLowerCase();

    // Check for a recent completed scan
    const existing = await this.tokenRepo.findByAddress(address);

    if (
      existing &&
      existing.status === TokenScanStatus.COMPLETED &&
      !dto.forceRescan &&
      this.isRecent(existing.updatedAt, this.CACHE_TTL_SECONDS)
    ) {
      this.logger.log(`Cache hit for token ${address}`);
      return {
        address,
        status: TokenScanStatus.COMPLETED,
        message: 'Returning cached scan result',
        estimatedTimeSeconds: 0,
      };
    }

    // Create or reset the token record
    const token = await this.tokenRepo.upsert({
      address,
      chain: dto.chain || 'moonbeam',
    });

    // Enqueue the scan job
    const job = await this.tokenQueue.add(
      'scan',
      {
        address,
        chain: dto.chain || 'moonbeam',
      },
      {
        priority: 1,
        attempts: this.config.get<number>('QUEUE_MAX_RETRIES', 3),
      },
    );

    await this.tokenRepo.update(address, {
      status: TokenScanStatus.PROCESSING,
    });

    this.logger.log(`Token scan queued — address: ${address}, job: ${job.id}`);

    return {
      address,
      status: TokenScanStatus.PROCESSING,
      message: 'Token scan initiated. Results will be ready shortly.',
      estimatedTimeSeconds: 10,
    };
  }

  async getScanResult(address: string): Promise<TokenRiskResult> {
    const token = await this.tokenRepo.findByAddress(address.toLowerCase());

    if (!token) {
      throw new NotFoundException(`Token ${address} not found. Submit for scanning first.`);
    }

    return this.toRiskResult(token);
  }

  async listResults(
    page = 1,
    limit = 20,
    chain?: string,
  ): Promise<{ items: TokenRiskResult[]; total: number }> {
    const [tokens, total] = await this.tokenRepo.findMany(page, limit, chain);
    return {
      items: tokens.map((t) => this.toRiskResult(t)),
      total,
    };
  }

  /**
   * Called by the queue worker with AI analysis results.
   */
  async saveAnalysisResult(
    address: string,
    result: {
      riskScore: number;
      rugPullProbability: number;
      liquiditySafety: number;
      isHoneypot: boolean;
      isMintable: boolean;
      isRenounced: boolean;
      buyTax: number;
      sellTax: number;
      top10HoldingsPct: number;
      aiAnalysis: Record<string, any>;
    },
  ): Promise<TokenEntity> {
    const token = await this.tokenRepo.update(address, {
      ...result,
      status: TokenScanStatus.COMPLETED,
    });

    // Submit risk score to blockchain
    try {
      await this.blockchain.submitTokenRisk(address, result.riskScore);
    } catch (err) {
      this.logger.warn(`Blockchain submission failed for token ${address}: ${err.message}`);
    }

    return token;
  }

  async markFailed(address: string, errorMessage: string): Promise<void> {
    await this.tokenRepo.update(address, {
      status: TokenScanStatus.FAILED,
      errorMessage,
    });
  }

  // ── Helpers ──────────────────────────────────────────────────────

  private toRiskResult(token: TokenEntity): TokenRiskResult {
    return {
      token: token.address,
      chain: token.chain,
      riskScore: token.riskScore,
      rugPullProbability: token.rugPullProbability,
      liquiditySafety: token.liquiditySafety,
      isHoneypot: token.isHoneypot,
      isMintable: token.isMintable,
      isRenounced: token.isRenounced,
      buyTax: token.buyTax,
      sellTax: token.sellTax,
      top10HoldingsPct: token.top10HoldingsPct,
      status: token.status,
    };
  }

  private isRecent(date: Date, maxAgeSeconds: number): boolean {
    return (Date.now() - new Date(date).getTime()) / 1000 < maxAgeSeconds;
  }
}
