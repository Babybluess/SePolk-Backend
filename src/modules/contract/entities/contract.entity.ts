import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export enum ScanStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum RiskLevel {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

@Entity('contracts')
export class ContractEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Keccak256 hash of the contract bytecode/source, used as on-chain identifier */
  @Index({ unique: true })
  @Column({ name: 'contract_hash', nullable: true })
  contractHash: string;

  /** Contract address on-chain (if deployed) */
  @Column({ name: 'contract_address', nullable: true })
  contractAddress: string;

  /** Name of the contract (e.g. "UniswapV3Pool.sol") */
  @Column({ name: 'contract_name', nullable: true })
  contractName: string;

  /** Full Solidity source code submitted for analysis */
  @Column({ name: 'source_code', type: 'text', nullable: true })
  sourceCode: string;

  /** Which parachain this contract was scanned for */
  @Column({ name: 'chain', default: 'moonbeam' })
  chain: string;

  /** Current processing status */
  @Column({ name: 'status', type: 'enum', enum: ScanStatus, default: ScanStatus.PENDING })
  status: ScanStatus;

  /** AI-computed security score 0–100 (higher = safer) */
  @Column({ name: 'security_score', type: 'int', nullable: true })
  securityScore: number;

  /** Aggregated risk level derived from security score */
  @Column({ name: 'risk_level', type: 'enum', enum: RiskLevel, nullable: true })
  riskLevel: RiskLevel;

  /** List of detected vulnerability types */
  @Column({ name: 'issues', type: 'jsonb', default: '[]' })
  issues: string[];

  /** Full AI analysis response stored as JSON */
  @Column({ name: 'ai_analysis', type: 'jsonb', nullable: true })
  aiAnalysis: Record<string, any>;

  /** Whether the result was written to the Polkadot chain */
  @Column({ name: 'on_chain_submitted', default: false })
  onChainSubmitted: boolean;

  /** On-chain transaction hash of the audit submission */
  @Column({ name: 'tx_hash', nullable: true })
  txHash: string;

  /** Error message if scanning failed */
  @Column({ name: 'error_message', nullable: true })
  errorMessage: string;

  /** ID of the BullMQ job processing this scan */
  @Column({ name: 'job_id', nullable: true })
  jobId: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
