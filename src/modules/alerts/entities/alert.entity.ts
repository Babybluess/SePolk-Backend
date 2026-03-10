import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

export enum AlertSeverity {
  INFO = 'INFO',
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum AlertType {
  EXPLOIT = 'exploit',
  LIQUIDITY = 'liquidity',
  ANOMALY = 'anomaly',
  RUG_PULL = 'rug_pull',
  PHISHING = 'phishing',
  HONEYPOT = 'honeypot',
}

@Entity('alerts')
export class AlertEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'type', type: 'enum', enum: AlertType })
  type: AlertType;

  @Column({ name: 'severity', type: 'enum', enum: AlertSeverity })
  severity: AlertSeverity;

  @Column({ name: 'title'})
  title: string;

  @Column({ name: 'message', type: 'text' })
  message: string;

  /** Related contract address (if applicable) */
  @Index()
  @Column({ name: 'contract_address', nullable: true })
  contractAddress: string;

  /** Which parachain this alert relates to */
  @Column({ name: 'chain', nullable: true })
  chain: string;

  /** Additional metadata (tx hash, protocol name, etc.) */
  @Column({ name: 'metadata', type: 'jsonb', nullable: true })
  metadata: Record<string, any>;

  /** Whether the alert has been acknowledged by an operator */
  @Column({ name: 'acknowledged', default: false })
  acknowledged: boolean;

  @Column({ name: 'acknowledged_at', nullable: true })
  acknowledgedAt: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
