import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AlertEntity, AlertSeverity, AlertType } from './entities/alert.entity';

export interface CreateAlertInput {
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  contractAddress?: string;
  chain?: string;
  metadata?: Record<string, any>;
}

@Injectable()
export class AlertService {
  private readonly logger = new Logger(AlertService.name);

  constructor(
    @InjectRepository(AlertEntity)
    private readonly repo: Repository<AlertEntity>,
  ) {}

  async create(input: CreateAlertInput): Promise<AlertEntity> {
    const alert = this.repo.create(input);
    const saved = await this.repo.save(alert);
    this.logger.warn(
      `🚨 [${input.severity}] ${input.title} — ${input.chain || 'unknown chain'}`,
    );
    return saved;
  }

  async findAll(
    page = 1,
    limit = 50,
    severity?: AlertSeverity,
    type?: AlertType,
    chain?: string,
  ): Promise<{ items: AlertEntity[]; total: number }> {
    const query = this.repo.createQueryBuilder('a')
      .orderBy('a.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (severity) query.andWhere('a.severity = :severity', { severity });
    if (type) query.andWhere('a.type = :type', { type });
    if (chain) query.andWhere('a.chain = :chain', { chain });

    const [items, total] = await query.getManyAndCount();
    return { items, total };
  }

  async findById(id: string): Promise<AlertEntity> {
    const alert = await this.repo.findOne({ where: { id } });
    if (!alert) throw new NotFoundException(`Alert ${id} not found`);
    return alert;
  }

  async acknowledge(id: string): Promise<AlertEntity> {
    await this.repo.update(id, {
      acknowledged: true,
      acknowledgedAt: new Date(),
    });
    return this.findById(id);
  }

  async getStats(): Promise<Record<AlertSeverity, number>> {
    const results = await this.repo
      .createQueryBuilder('a')
      .select('a.severity', 'severity')
      .addSelect('COUNT(*)', 'count')
      .groupBy('a.severity')
      .getRawMany();

    return results.reduce((acc, r) => {
      acc[r.severity] = parseInt(r.count, 10);
      return acc;
    }, {} as Record<AlertSeverity, number>);
  }
}
