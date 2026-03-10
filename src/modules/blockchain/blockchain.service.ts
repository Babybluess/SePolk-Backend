/**
 * Blockchain Service
 * Manages the Polkadot.js API connection and provides methods for:
 * - Submitting audit results on-chain
 * - Submitting token risk scores on-chain
 * - Querying existing audit results from the chain
 *
 * Uses a service account (keyring pair) to sign and submit extrinsics.
 */
import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiPromise, WsProvider, Keyring } from '@polkadot/api';
import { KeyringPair } from '@polkadot/keyring/types';
import { cryptoWaitReady } from '@polkadot/util-crypto';
import { createHash } from 'crypto';

// ── Types ──────────────────────────────────────────────────────────

export interface AuditSubmissionResult {
  txHash: string;
  blockHash: string;
  success: boolean;
  error?: string;
}

export interface OnChainAuditRecord {
  contractHash: string;
  securityScore: number;
  submittedAt: string;
  submitter: string;
}

// ── Service ────────────────────────────────────────────────────────

@Injectable()
export class BlockchainService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BlockchainService.name);
  private api: ApiPromise | null = null;
  private serviceAccount: KeyringPair | null = null;
  private isConnected = false;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    await this.connect();
  }

  async onModuleDestroy() {
    await this.disconnect();
  }

  /**
   * Establishes WebSocket connection to the Substrate node
   * and initializes the service signing account.
   */
  async connect(): Promise<void> {
    const rpcUrl = this.config.get<string>('POLKADOT_RPC_URL', 'wss://rpc.polkadot.io');

    try {
      this.logger.log(`Connecting to Substrate node: ${rpcUrl}`);

      // Wait for WASM crypto to be ready
      await cryptoWaitReady();

      const provider = new WsProvider(rpcUrl, 3_000, {}, 10_000);

      // Handle provider events
      provider.on('connected', () => {
        this.isConnected = true;
        this.logger.log('✅ Connected to Substrate node');
      });
      provider.on('disconnected', () => {
        this.isConnected = false;
        this.logger.warn('⚠️  Disconnected from Substrate node');
      });
      provider.on('error', (err) => {
        this.logger.error(`Substrate provider error: ${err}`);
      });

      this.api = await ApiPromise.create({
        provider,
        throwOnConnect: false,
      });

      await this.api.isReady;

      // Initialize service account for signing transactions
      await this.initServiceAccount();

      const chainInfo = await this.getChainInfo();
      this.logger.log(`Connected to chain: ${chainInfo.name} v${chainInfo.version}`);

    } catch (error) {
      this.logger.error(`Failed to connect to Substrate node: ${error.message}`);
      // Don't throw — service should work even without blockchain connection
    }
  }

  async disconnect(): Promise<void> {
    if (this.api) {
      await this.api.disconnect();
      this.api = null;
      this.isConnected = false;
      this.logger.log('Disconnected from Substrate node');
    }
  }

  /**
   * Loads the service account keypair from the configured private key.
   * Supports both mnemonic phrases and development accounts (//Alice).
   */
  private async initServiceAccount(): Promise<void> {
    const privateKey = this.config.get<string>('SERVICE_PRIVATE_KEY', '//Alice');

    const keyring = new Keyring({ type: 'sr25519' });

    if (privateKey.startsWith('//')) {
      // Development account (e.g., //Alice, //Bob)
      this.serviceAccount = keyring.addFromUri(privateKey);
    } else {
      // Production: seed phrase or raw private key
      this.serviceAccount = keyring.addFromMnemonic(privateKey);
    }

    this.logger.log(`Service account loaded: ${this.serviceAccount.address}`);
  }

  /**
   * Submits a contract audit result to the blockchain.
   * Uses the custom_submitAudit extrinsic from the AI Guardian pallet.
   *
   * @param contractHash - Keccak256 hash of contract bytecode
   * @param score - Security score 0–100
   */
  async submitAuditResult(
    contractHash: string,
    score: number,
  ): Promise<AuditSubmissionResult> {
    if (!this.isConnected || !this.api || !this.serviceAccount) {
      this.logger.warn('Blockchain not connected — skipping on-chain submission');
      return {
        txHash: 'skipped',
        blockHash: 'skipped',
        success: false,
        error: 'Not connected to blockchain',
      };
    }

    return new Promise((resolve) => {
      this.logger.log(`Submitting audit result for hash ${contractHash}, score: ${score}`);

      try {
        // Use system.remark as a placeholder for the actual AI Guardian pallet call.
        // In production, replace with: this.api.tx.aiGuardian.submitAuditResult(...)
        const remark = JSON.stringify({
          type: 'audit_result',
          contractHash,
          score,
          timestamp: Date.now(),
        });

        this.api!.tx.system
          .remark(remark)
          .signAndSend(this.serviceAccount!, ({ status, events, dispatchError }) => {
            if (status.isInBlock) {
              // Check for dispatch errors
              if (dispatchError) {
                let errMsg = dispatchError.toString();
                if (dispatchError.isModule) {
                  const decoded = this.api!.registry.findMetaError(dispatchError.asModule);
                  errMsg = `${decoded.section}.${decoded.name}: ${decoded.docs}`;
                }
                this.logger.error(`On-chain tx failed: ${errMsg}`);
                resolve({
                  txHash: 'failed',
                  blockHash: status.asInBlock.toHex(),
                  success: false,
                  error: errMsg,
                });
              } else {
                const txHash = this.getEventTxHash(events);
                this.logger.log(`✅ Audit submitted in block ${status.asInBlock.toHex()}`);
                resolve({
                  txHash: txHash || status.asInBlock.toHex(),
                  blockHash: status.asInBlock.toHex(),
                  success: true,
                });
              }
            }
          })
          .catch((error) => {
            this.logger.error(`Transaction submission failed: ${error.message}`);
            resolve({
              txHash: 'error',
              blockHash: '',
              success: false,
              error: error.message,
            });
          });
      } catch (error) {
        resolve({
          txHash: 'error',
          blockHash: '',
          success: false,
          error: error.message,
        });
      }
    });
  }

  /**
   * Submits a token risk score to the blockchain.
   *
   * @param tokenAddress - EVM token contract address
   * @param score - Risk score 0–100 (higher = safer)
   */
  async submitTokenRisk(
    tokenAddress: string,
    score: number,
  ): Promise<AuditSubmissionResult> {
    if (!this.isConnected || !this.api || !this.serviceAccount) {
      this.logger.warn('Blockchain not connected — skipping token risk submission');
      return {
        txHash: 'skipped',
        blockHash: 'skipped',
        success: false,
        error: 'Not connected to blockchain',
      };
    }

    return new Promise((resolve) => {
      this.logger.log(`Submitting token risk for ${tokenAddress}, score: ${score}`);

      try {
        const remark = JSON.stringify({
          type: 'token_risk',
          tokenAddress,
          score,
          timestamp: Date.now(),
        });

        this.api!.tx.system
          .remark(remark)
          .signAndSend(this.serviceAccount!, ({ status, dispatchError }) => {
            if (status.isInBlock) {
              if (dispatchError) {
                resolve({
                  txHash: 'failed',
                  blockHash: status.asInBlock.toHex(),
                  success: false,
                  error: dispatchError.toString(),
                });
              } else {
                resolve({
                  txHash: status.asInBlock.toHex(),
                  blockHash: status.asInBlock.toHex(),
                  success: true,
                });
              }
            }
          })
          .catch((error) => {
            resolve({ txHash: 'error', blockHash: '', success: false, error: error.message });
          });
      } catch (error) {
        resolve({ txHash: 'error', blockHash: '', success: false, error: error.message });
      }
    });
  }

  /**
   * Queries an existing audit record from the blockchain.
   * In production this would query the AI Guardian pallet storage.
   */
  async queryAudit(contractHash: string): Promise<OnChainAuditRecord | null> {
    if (!this.isConnected || !this.api) {
      return null;
    }

    try {
      // Placeholder: in production query aiGuardian.auditResults(contractHash)
      // const result = await this.api.query.aiGuardian.auditResults(contractHash);
      this.logger.debug(`Querying on-chain audit for hash: ${contractHash}`);
      return null;
    } catch (error) {
      this.logger.error(`Failed to query audit: ${error.message}`);
      return null;
    }
  }

  /**
   * Returns basic chain information (name, version, peers).
   */
  async getChainInfo(): Promise<{ name: string; version: string; peers: number }> {
    if (!this.api) {
      return { name: 'offline', version: '0', peers: 0 };
    }

    try {
      const [chain, version, peers] = await Promise.all([
        this.api.rpc.system.chain(),
        this.api.rpc.system.version(),
        this.api.rpc.system.peers(),
      ]);

      return {
        name: chain.toString(),
        version: version.toString(),
        peers: peers.length,
      };
    } catch (error) {
      return { name: 'error', version: '0', peers: 0 };
    }
  }

  getConnectionStatus(): boolean {
    return this.isConnected;
  }

  /**
   * Hashes a contract's source code for use as the on-chain identifier.
   */
  hashContract(sourceCode: string): string {
    return createHash('sha256').update(sourceCode).digest('hex');
  }

  /**
   * Extracts tx hash from block events (helper).
   */
  private getEventTxHash(events: any[]): string | null {
    for (const { event } of events) {
      if (this.api!.events.system.ExtrinsicSuccess.is(event)) {
        return event.hash?.toHex() || null;
      }
    }
    return null;
  }
}
