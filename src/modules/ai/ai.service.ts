/**
 * AI Service Client
 * Communicates with the FastAPI AI engine for contract and token analysis.
 * Handles retries, timeouts, and error mapping.
 */
import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance, AxiosError } from 'axios';

// ── Types ──────────────────────────────────────────────────────────

export interface ContractAnalysisRequest {
  contractId: string;
  sourceCode?: string;
  contractAddress?: string;
  contractName?: string;
  chain: string;
}

export interface ContractVulnerability {
  id: string;
  type: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
  line?: number;
  description: string;
  recommendation: string;
  cwe?: string;   // Common Weakness Enumeration ID
}

export interface ContractAnalysisResult {
  contractId: string;
  securityScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  vulnerabilities: ContractVulnerability[];
  issues: string[];            // Human-readable summary list
  analysisVersion: string;
  analyzedAt: string;
  gasOptimizations?: string[];
  metadata?: Record<string, any>;
}

export interface TokenAnalysisRequest {
  address: string;
  chain: string;
  liquidityData?: Record<string, any>;
  holderData?: Record<string, any>;
}

export interface TokenAnalysisResult {
  address: string;
  riskScore: number;
  rugPullProbability: number;
  liquiditySafety: number;
  isHoneypot: boolean;
  isMintable: boolean;
  isRenounced: boolean;
  buyTax: number;
  sellTax: number;
  top10HoldingsPct: number;
  flags: string[];             // Warning flags like "UNLIMITED_MINT", "HIGH_SELL_TAX"
  analysisVersion: string;
  analyzedAt: string;
}

// ── Service ────────────────────────────────────────────────────────

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly client: AxiosInstance;

  constructor(private readonly config: ConfigService) {
    const baseURL = config.get<string>('AI_ENGINE_URL', 'http://localhost:8000');
    const apiKey  = config.get<string>('AI_ENGINE_API_KEY', '');
    const timeout = config.get<number>('AI_ENGINE_TIMEOUT', 30_000);

    this.client = axios.create({
      baseURL,
      timeout,
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey && { 'X-API-Key': apiKey }),
      },
    });

    // Request interceptor — log outgoing calls
    this.client.interceptors.request.use((req) => {
      this.logger.debug(`→ AI Engine: ${req.method?.toUpperCase()} ${req.url}`);
      return req;
    });

    // Response interceptor — log and map errors
    this.client.interceptors.response.use(
      (res) => {
        this.logger.debug(`← AI Engine: ${res.status} ${res.config.url}`);
        return res;
      },
      (error: AxiosError) => {
        this.logger.error(
          `← AI Engine ERROR: ${error.response?.status} ${error.config?.url} — ${error.message}`,
        );
        return Promise.reject(error);
      },
    );
  }

  /**
   * Submits a smart contract to the AI engine for deep vulnerability analysis.
   * The AI engine performs AST parsing, CFG analysis, and ML-based detection.
   */
  async analyzeContract(
    request: ContractAnalysisRequest,
  ): Promise<ContractAnalysisResult> {
    try {
      const { data } = await this.client.post<ContractAnalysisResult>(
        '/analyze-contract',
        {
          contract_id: request.contractId,
          source_code: request.sourceCode,
          contract_address: request.contractAddress,
          contract_name: request.contractName,
          chain: request.chain,
        },
      );

      this.logger.log(
        `Contract ${request.contractId} analyzed — score: ${data.securityScore}/100, risk: ${data.riskLevel}`,
      );

      return data;
    } catch (error) {
      throw this.handleAiError(error, 'contract analysis');
    }
  }

  /**
   * Submits a token address to the AI engine for rug-pull and scam detection.
   * AI engine checks liquidity patterns, ownership distribution, and contract behavior.
   */
  async analyzeToken(request: TokenAnalysisRequest): Promise<TokenAnalysisResult> {
    try {
      const { data } = await this.client.post<TokenAnalysisResult>(
        '/analyze-token',
        {
          address: request.address,
          chain: request.chain,
          liquidity_data: request.liquidityData,
          holder_data: request.holderData,
        },
      );

      this.logger.log(
        `Token ${request.address} analyzed — risk: ${data.riskScore}/100, rug: ${data.rugPullProbability}%`,
      );

      return data;
    } catch (error) {
      throw this.handleAiError(error, 'token analysis');
    }
  }

  /**
   * Checks AI engine health status.
   */
  async checkHealth(): Promise<{ status: string; version: string; uptime: number }> {
    try {
      const { data } = await this.client.get('/health');
      return data;
    } catch {
      return { status: 'unavailable', version: 'unknown', uptime: 0 };
    }
  }

  /**
   * Maps axios errors to NestJS HTTP exceptions with contextual messages.
   */
  private handleAiError(error: any, context: string): HttpException {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const message = error.response?.data?.detail || error.message;

      if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        return new HttpException(
          `AI engine timeout during ${context}. Please try again.`,
          HttpStatus.GATEWAY_TIMEOUT,
        );
      }

      if (!error.response) {
        return new HttpException(
          `AI engine unreachable. Service may be down.`,
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      return new HttpException(
        `AI engine error during ${context}: ${message}`,
        status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    return new HttpException(
      `Unexpected error during ${context}`,
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }
}
