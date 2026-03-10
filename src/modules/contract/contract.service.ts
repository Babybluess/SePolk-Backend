/**
 * Contract Service
 * Business logic for smart contract scanning workflow:
 * 1. Validate & persist request
 * 2. Compute contract hash
 * 3. Enqueue BullMQ job
 * 4. Return immediate acknowledgment
 *
 * Results are processed asynchronously by the queue worker.
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import { ContractRepository } from './contract.repository';
import { BlockchainService } from '../blockchain/blockchain.service';
import { ScanContractDto } from './dto/scan-contract.dto';
import {
  ContractEntity,
  ScanStatus,
  RiskLevel,
} from './entities/contract.entity';

export const CONTRACT_SCAN_QUEUE = 'contract-scan';

// ── Response types ─────────────────────────────────────────────────

export interface ScanContractResponse {
  contractId: string;
  status: ScanStatus;
  message: string;
  estimatedTimeSeconds: number;
}

export interface ContractScanResult {
  contractId: string;
  securityScore: number;
  riskLevel: RiskLevel;
  issues: string[];
  status: ScanStatus;
  onChainSubmitted: boolean;
  txHash?: string;
  analyzedAt?: Date;
}

@Injectable()
export class ContractService {
  private readonly logger = new Logger(ContractService.name);

  constructor(
    private readonly contractRepo: ContractRepository,
    private readonly blockchain: BlockchainService,
    @InjectQueue(CONTRACT_SCAN_QUEUE)
    private readonly contractQueue: Queue,
    private readonly config: ConfigService,
  ) {}

  /**
   * Initiates a contract scan:
   * - Validates that at least sourceCode or address is provided
   * - Checks if we already have a recent result (cache check)
   * - Persists a new scan record
   * - Enqueues the scan job
   */
  async initiateScan(dto: ScanContractDto): Promise<ScanContractResponse> {
    if (!dto.sourceCode && !dto.contractAddress) {
      throw new BadRequestException(
        'Either sourceCode or contractAddress must be provided',
      );
    }

    // Compute hash for deduplication
    let contractHash: string | undefined;
    if (dto.sourceCode) {
      contractHash = this.blockchain.hashContract(dto.sourceCode);

      // Check if we've already scanned this exact code recently (< 1 hour)
      const existing = await this.contractRepo.findByHash(contractHash);
      if (
        existing &&
        existing.status === ScanStatus.COMPLETED &&
        this.isRecent(existing.updatedAt, 3600)
      ) {
        this.logger.log(`Cache hit for contract hash ${contractHash}`);
        return {
          contractId: existing.id,
          status: existing.status,
          message: 'Returning cached scan result',
          estimatedTimeSeconds: 0,
        };
      }
    }

    // Persist the scan request
    const contract = await this.contractRepo.create({
      sourceCode: dto.sourceCode,
      contractAddress: dto.contractAddress,
      contractName: dto.contractName,
      chain: dto.chain || 'moonbeam',
      contractHash,
    });

    // Enqueue the scan job with data needed by the worker
    const job = await this.contractQueue.add(
      'scan',
      {
        contractId: contract.id,
        sourceCode: dto.sourceCode,
        contractAddress: dto.contractAddress,
        contractName: dto.contractName,
        chain: dto.chain || 'moonbeam',
        contractHash,
      },
      {
        priority: 1,
        attempts: this.config.get<number>('QUEUE_MAX_RETRIES', 3),
      },
    );

    // Update record with job ID for tracking
    await this.contractRepo.update(contract.id, {
      jobId: job.id?.toString(),
      status: ScanStatus.PROCESSING,
    });

    this.logger.log(
      `Contract scan queued — id: ${contract.id}, job: ${job.id}`,
    );

    return {
      contractId: contract.id,
      status: ScanStatus.PROCESSING,
      message: 'Contract scan initiated. Results will be ready shortly.',
      estimatedTimeSeconds: 15,
    };
  }

  /**
   * Returns the current state and results of a contract scan.
   */
  async getScanResult(id: string): Promise<ContractScanResult> {
    const contract = await this.contractRepo.findById(id);

    if (!contract) {
      throw new NotFoundException(`Contract scan ${id} not found`);
    }

    return this.toScanResult(contract);
  }

  /**
   * Lists scan results with pagination and optional filters.
   */
  async listScans(
    page = 1,
    limit = 20,
    chain?: string,
    riskLevel?: RiskLevel,
  ): Promise<{ items: ContractScanResult[]; total: number; page: number; limit: number }> {
    const [contracts, total] = await this.contractRepo.findMany(
      page,
      limit,
      chain,
      riskLevel,
    );

    return {
      items: contracts.map((c) => this.toScanResult(c)),
      total,
      page,
      limit,
    };
  }

  /**
   * Called by the queue worker once AI analysis is complete.
   * Updates the database and optionally submits to the blockchain.
   */
  async saveAnalysisResult(
    contractId: string,
    analysisResult: {
      securityScore: number;
      riskLevel: string;
      issues: string[];
      aiAnalysis: Record<string, any>;
      contractHash: string;
    },
  ): Promise<ContractEntity> {
    const contract = await this.contractRepo.update(contractId, {
      status: ScanStatus.COMPLETED,
      securityScore: analysisResult.securityScore,
      riskLevel: analysisResult.riskLevel as RiskLevel,
      issues: analysisResult.issues,
      aiAnalysis: analysisResult.aiAnalysis,
      contractHash: analysisResult.contractHash,
    });

    // Submit to blockchain
    try {
      const submission = await this.blockchain.submitAuditResult(
        analysisResult.contractHash,
        analysisResult.securityScore,
      );

      await this.contractRepo.update(contractId, {
        onChainSubmitted: submission.success,
        txHash: submission.txHash,
      });

      this.logger.log(
        `Audit result for ${contractId} submitted on-chain: ${submission.txHash}`,
      );
    } catch (err) {
      this.logger.warn(
        `On-chain submission failed for ${contractId}: ${err.message}`,
      );
    }

    return contract;
  }

  /**
   * Marks a scan as failed with the error reason.
   */
  async markFailed(contractId: string, errorMessage: string): Promise<void> {
    await this.contractRepo.update(contractId, {
      status: ScanStatus.FAILED,
      errorMessage,
    });
  }

  // ── Helpers ──────────────────────────────────────────────────────

  private toScanResult(contract: ContractEntity): ContractScanResult {
    return {
      contractId: contract.id,
      securityScore: contract.securityScore,
      riskLevel: contract.riskLevel,
      issues: contract.issues || [],
      status: contract.status,
      onChainSubmitted: contract.onChainSubmitted,
      txHash: contract.txHash,
      analyzedAt: contract.updatedAt,
    };
  }

  private isRecent(date: Date, maxAgeSeconds: number): boolean {
    return (Date.now() - new Date(date).getTime()) / 1000 < maxAgeSeconds;
  }
}
