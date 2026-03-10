/**
 * Contract Scan Worker
 * BullMQ processor that handles the contract-scan queue.
 *
 * Processing flow:
 * 1. Receive job with contract data
 * 2. Call AI engine for vulnerability analysis
 * 3. Map and validate AI response
 * 4. Persist results via ContractService
 * 5. Create any critical alerts
 * 6. On-chain submission is handled inside ContractService
 */
import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { AiService, ContractAnalysisResult } from '../../ai/ai.service';
import { ContractService, CONTRACT_SCAN_QUEUE } from '../../contract/contract.service';
import { AlertService } from '../../alerts/alert.service';
import { AlertSeverity, AlertType } from '../../alerts/entities/alert.entity';
import { RiskLevel } from '../../contract/entities/contract.entity';

// Shape of data stored in the BullMQ job
export interface ContractScanJobData {
  contractId: string;
  sourceCode?: string;
  contractAddress?: string;
  contractName?: string;
  chain: string;
  contractHash?: string;
}

@Processor(CONTRACT_SCAN_QUEUE, {
  concurrency: 5, // Process up to 5 contracts simultaneously
})
export class ContractScanWorker extends WorkerHost {
  private readonly logger = new Logger(ContractScanWorker.name);

  constructor(
    private readonly aiService: AiService,
    private readonly contractService: ContractService,
    private readonly alertService: AlertService,
  ) {
    super();
  }

  /**
   * Main job processor — called automatically for each queued job.
   */
  async process(job: Job<ContractScanJobData>): Promise<ContractAnalysisResult> {
    const { contractId, sourceCode, contractAddress, contractName, chain } = job.data;

    this.logger.log(
      `Processing contract scan job ${job.id} for contract ${contractId}`,
    );

    // Update progress as we go through stages
    await job.updateProgress(10);

    try {
      // ── Stage 1: Call AI Engine ──────────────────────────────────
      this.logger.debug(`Calling AI engine for contract ${contractId}`);
      await job.updateProgress(25);

      const analysisResult = await this.aiService.analyzeContract({
        contractId,
        sourceCode,
        contractAddress,
        contractName: contractName || 'Unknown',
        chain,
      });

      await job.updateProgress(70);

      // ── Stage 2: Persist results ─────────────────────────────────
      this.logger.debug(`Saving analysis results for contract ${contractId}`);

      const contractHash = job.data.contractHash ||
        (sourceCode ? this.hashCode(sourceCode) : contractAddress) || '';

      await this.contractService.saveAnalysisResult(contractId, {
        securityScore: analysisResult.securityScore,
        riskLevel: analysisResult.riskLevel,
        issues: analysisResult.issues,
        aiAnalysis: {
          vulnerabilities: analysisResult.vulnerabilities,
          gasOptimizations: analysisResult.gasOptimizations,
          analysisVersion: analysisResult.analysisVersion,
          analyzedAt: analysisResult.analyzedAt,
        },
        contractHash,
      });

      await job.updateProgress(90);

      // ── Stage 3: Create alerts for critical findings ─────────────
      await this.createAlertsForFindings(analysisResult, contractAddress || '', chain);

      await job.updateProgress(100);

      this.logger.log(
        `✅ Contract ${contractId} scan complete — score: ${analysisResult.securityScore}, risk: ${analysisResult.riskLevel}`,
      );

      return analysisResult;

    } catch (error) {
      this.logger.error(
        `Contract scan job ${job.id} failed: ${error.message}`,
        error.stack,
      );

      // Mark the contract as failed in DB
      await this.contractService.markFailed(contractId, error.message);
      throw error; // Rethrow so BullMQ can handle retries
    }
  }

  /**
   * Creates security alerts for critical and high-severity findings.
   */
  private async createAlertsForFindings(
    result: ContractAnalysisResult,
    contractAddress: string,
    chain: string,
  ): Promise<void> {
    const criticalVulns = result.vulnerabilities?.filter(
      (v) => v.severity === 'CRITICAL' || v.severity === 'HIGH',
    );

    for (const vuln of criticalVulns || []) {
      await this.alertService.create({
        type: AlertType.EXPLOIT,
        severity: vuln.severity === 'CRITICAL'
          ? AlertSeverity.CRITICAL
          : AlertSeverity.HIGH,
        title: `${vuln.type} Detected`,
        message: `${vuln.description} — ${vuln.recommendation}`,
        contractAddress,
        chain,
        metadata: {
          vulnerabilityId: vuln.id,
          line: vuln.line,
          cwe: vuln.cwe,
          securityScore: result.securityScore,
        },
      });
    }

    // Alert if overall risk is critical
    if (result.riskLevel === 'CRITICAL') {
      await this.alertService.create({
        type: AlertType.ANOMALY,
        severity: AlertSeverity.CRITICAL,
        title: 'Critical Risk Contract Detected',
        message: `Contract scored ${result.securityScore}/100 with CRITICAL risk level. ${result.issues.length} issues found.`,
        contractAddress,
        chain,
        metadata: { securityScore: result.securityScore, issueCount: result.issues.length },
      });
    }
  }

  // ── Worker Event Hooks ──────────────────────────────────────────

  @OnWorkerEvent('completed')
  onCompleted(job: Job) {
    this.logger.log(`Contract scan job ${job.id} completed in ${(job.processedOn || Date.now()) - job.timestamp}ms`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error) {
    this.logger.error(
      `Contract scan job ${job.id} failed (attempt ${job.attemptsMade}/${job.opts.attempts}): ${error.message}`,
    );
  }

  @OnWorkerEvent('stalled')
  onStalled(jobId: string) {
    this.logger.warn(`Contract scan job ${jobId} stalled — will be retried`);
  }

  private hashCode(code: string): string {
    const { createHash } = require('crypto');
    return createHash('sha256').update(code).digest('hex');
  }
}
