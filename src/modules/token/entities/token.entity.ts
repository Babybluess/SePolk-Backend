import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export enum TokenScanStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

@Entity('tokens')
export class TokenEntity {
  /** Token contract address is the primary key */
  @PrimaryColumn({ name: 'address' })
  address: string;

  @Column({ name: 'chain', default: 'moonbeam' })
  chain: string;

  @Column({ name: 'name', nullable: true })
  name: string;

  @Column({ name: 'symbol', nullable: true })
  symbol: string;

  /** Overall risk score 0–100 (higher = safer) */
  @Column({ name: 'risk_score', type: 'int', nullable: true })
  riskScore: number;

  /** Probability 0–100 that this token is a rug-pull */
  @Column({ name: 'rug_pull_probability', type: 'float', nullable: true })
  rugPullProbability: number;

  /** Liquidity pool safety score */
  @Column({ name: 'liquidity_safety', type: 'float', nullable: true })
  liquiditySafety: number;

  /** Percentage held by top 10 wallets */
  @Column({ name: 'top10_holdings_pct', type: 'float', nullable: true })
  top10HoldingsPct: number;

  /** Number of unique holders */
  @Column({ name: 'holder_count', nullable: true })
  holderCount: number;

  /** Buy tax percentage */
  @Column({ name: 'buy_tax', type: 'float', nullable: true })
  buyTax: number;

  /** Sell tax percentage */
  @Column({ name: 'sell_tax', type: 'float', nullable: true })
  sellTax: number;

  /** Whether the contract has a mint function */
  @Column({ name: 'is_mintable', default: false })
  isMintable: boolean;

  /** Whether contract ownership has been renounced */
  @Column({ name: 'is_renounced', default: false })
  isRenounced: boolean;

  /** Whether this token behaves as a honeypot */
  @Column({ name: 'is_honeypot', default: false })
  isHoneypot: boolean;

  /** Whether liquidity is locked */
  @Column({ name: 'liquidity_locked', default: false })
  liquidityLocked: boolean;

  @Column({ name: 'status', type: 'enum', enum: TokenScanStatus, default: TokenScanStatus.PENDING })
  status: TokenScanStatus;

  /** Full AI analysis response */
  @Column({ name: 'ai_analysis', type: 'jsonb', nullable: true })
  aiAnalysis: Record<string, any>;

  @Column({ name: 'error_message', nullable: true })
  errorMessage: string;

  @Column({ name: 'job_id', nullable: true })
  jobId: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
