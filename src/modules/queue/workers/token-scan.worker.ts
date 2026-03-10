/**
 * Token Scan Worker
 * BullMQ processor for the token-scan queue.
 *
 * Processing flow:
 * 1. Receive job with token address + chain
 * 2. Fetch on-chain token data (liquidity, holders, contract code)
 * 3. Call AI engine for risk analysis
 * 4. Persist results
 * 5. Create alerts for high-risk tokens
 */
import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import axios from 'axios';
import { AiService, TokenAnalysisResult } from '../../ai/ai.service';
import { TokenService, TOKEN_SCAN_QUEUE } from '../../token/token.service';
import { AlertService } from '../../alerts/alert.service';
import { AlertSeverity, AlertType } from '../../alerts/entities/alert.entity';

export interface TokenScanJobData {
  address: string;
  chain: string;
}

// ── On-chain data shapes ───────────────────────────────────────────

interface LiquidityData {
  totalLiquidity: number;
  liquidityLocked: boolean;
  lockExpiry?: string;
  poolAddress?: string;
}

interface HolderData {
  totalHolders: number;
  top10Percentage: number;
  deployerBalance: number;
}

@Processor(TOKEN_SCAN_QUEUE, {
  concurrency: 10, // Tokens are faster to scan
})
export class TokenScanWorker extends WorkerHost {
  private readonly logger = new Logger(TokenScanWorker.name);

  constructor(
    private readonly aiService: AiService,
    private readonly tokenService: TokenService,
    private readonly alertService: AlertService,
  ) {
    super();
  }

  async process(job: Job<TokenScanJobData>): Promise<TokenAnalysisResult> {
    const { address, chain } = job.data;

    this.logger.log(`Processing token scan job ${job.id} for ${address} on ${chain}`);
    await job.updateProgress(10);

    try {
      // ── Stage 1: Fetch on-chain data ─────────────────────────────
      this.logger.debug(`Fetching on-chain data for token ${address}`);
      const [liquidityData, holderData] = await Promise.allSettled([
        this.fetchLiquidityData(address, chain),
        this.fetchHolderData(address, chain),
      ]);

      await job.updateProgress(40);

      // ── Stage 2: Call AI engine ──────────────────────────────────
      this.logger.debug(`Calling AI engine for token ${address}`);

      const analysisResult = await this.aiService.analyzeToken({
        address,
        chain,
        liquidityData: liquidityData.status === 'fulfilled' ? liquidityData.value : {},
        holderData: holderData.status === 'fulfilled' ? holderData.value : {},
      });

      await job.updateProgress(80);

      // ── Stage 3: Persist results ─────────────────────────────────
      await this.tokenService.saveAnalysisResult(address, {
        riskScore: analysisResult.riskScore,
        rugPullProbability: analysisResult.rugPullProbability,
        liquiditySafety: analysisResult.liquiditySafety,
        isHoneypot: analysisResult.isHoneypot,
        isMintable: analysisResult.isMintable,
        isRenounced: analysisResult.isRenounced,
        buyTax: analysisResult.buyTax,
        sellTax: analysisResult.sellTax,
        top10HoldingsPct: analysisResult.top10HoldingsPct,
        aiAnalysis: {
          flags: analysisResult.flags,
          analysisVersion: analysisResult.analysisVersion,
          analyzedAt: analysisResult.analyzedAt,
        },
      });

      // ── Stage 4: Create alerts ───────────────────────────────────
      await this.createAlerts(analysisResult, chain);

      await job.updateProgress(100);

      this.logger.log(
        `✅ Token ${address} scan complete — risk: ${analysisResult.riskScore}/100, rug: ${analysisResult.rugPullProbability}%`,
      );

      return analysisResult;

    } catch (error) {
      this.logger.error(`Token scan job ${job.id} failed: ${error.message}`);
      await this.tokenService.markFailed(address, error.message);
      throw error;
    }
  }

  /**
   * Fetches liquidity pool data from a DEX indexer or subgraph.
   * In production: integrate with StellaSwap/HydraDX GraphQL APIs.
   */
  private async fetchLiquidityData(
    address: string,
    chain: string,
  ): Promise<LiquidityData> {
    try {
      // Production: replace with actual DEX API calls
      // e.g. await axios.get(`https://api.stellaswap.com/liquidity/${address}`)
      this.logger.debug(`Fetching liquidity for ${address} on ${chain}`);

      // Stubbed: return sensible defaults for now
      return {
        totalLiquidity: 0,
        liquidityLocked: false,
      };
    } catch (error) {
      this.logger.warn(`Failed to fetch liquidity data for ${address}: ${error.message}`);
      return { totalLiquidity: 0, liquidityLocked: false };
    }
  }

  /**
   * Fetches holder distribution data.
   * In production: integrate with block explorer APIs.
   */
  private async fetchHolderData(
    address: string,
    chain: string,
  ): Promise<HolderData> {
    try {
      // Production: call Moonbeam/Subscan explorer API
      this.logger.debug(`Fetching holder data for ${address} on ${chain}`);

      return {
        totalHolders: 0,
        top10Percentage: 0,
        deployerBalance: 0,
      };
    } catch (error) {
      this.logger.warn(`Failed to fetch holder data for ${address}: ${error.message}`);
      return { totalHolders: 0, top10Percentage: 0, deployerBalance: 0 };
    }
  }

  /**
   * Creates security alerts based on token analysis flags.
   */
  private async createAlerts(
    result: TokenAnalysisResult,
    chain: string,
  ): Promise<void> {
    // Alert for honeypot detection
    if (result.isHoneypot) {
      await this.alertService.create({
        type: AlertType.HONEYPOT,
        severity: AlertSeverity.CRITICAL,
        title: 'Honeypot Token Detected',
        message: `Token ${result.address} is a honeypot — users cannot sell their tokens.`,
        chain,
        metadata: { address: result.address, riskScore: result.riskScore },
      });
    }

    // Alert for high rug-pull probability
    if (result.rugPullProbability > 70) {
      await this.alertService.create({
        type: AlertType.RUG_PULL,
        severity: result.rugPullProbability > 85 ? AlertSeverity.CRITICAL : AlertSeverity.HIGH,
        title: 'High Rug-Pull Probability',
        message: `Token ${result.address} has ${result.rugPullProbability.toFixed(0)}% rug-pull probability. Extreme caution advised.`,
        chain,
        metadata: {
          address: result.address,
          rugPullProbability: result.rugPullProbability,
          flags: result.flags,
        },
      });
    }

    // Alert for suspicious sell tax (> 15%)
    if (result.sellTax > 15) {
      await this.alertService.create({
        type: AlertType.ANOMALY,
        severity: AlertSeverity.HIGH,
        title: 'Extreme Sell Tax Detected',
        message: `Token ${result.address} has ${result.sellTax}% sell tax — possible exit scam mechanism.`,
        chain,
        metadata: { address: result.address, sellTax: result.sellTax },
      });
    }
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job) {
    this.logger.log(`Token scan job ${job.id} completed`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error) {
    this.logger.error(`Token scan job ${job.id} failed: ${error.message}`);
  }
}
