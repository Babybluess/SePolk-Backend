/**
 * Contract Repository
 * Abstracts all database operations for the contracts table.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindManyOptions } from 'typeorm';
import { ContractEntity, ScanStatus, RiskLevel } from './entities/contract.entity';

export interface CreateContractInput {
  sourceCode?: string;
  contractAddress?: string;
  contractName?: string;
  chain: string;
  contractHash?: string;
  jobId?: string;
}

export interface UpdateContractInput {
  status?: ScanStatus;
  securityScore?: number;
  riskLevel?: RiskLevel;
  issues?: string[];
  aiAnalysis?: Record<string, any>;
  onChainSubmitted?: boolean;
  txHash?: string;
  errorMessage?: string;
  contractHash?: string;
  jobId?: string;
}

@Injectable()
export class ContractRepository {
  constructor(
    @InjectRepository(ContractEntity)
    private readonly repo: Repository<ContractEntity>,
  ) {}

  async create(input: CreateContractInput): Promise<ContractEntity> {
    const entity = this.repo.create({
      ...input,
      status: ScanStatus.PENDING,
    });
    return this.repo.save(entity);
  }

  async findById(id: string): Promise<ContractEntity | null> {
    return this.repo.findOne({ where: { id } });
  }

  async findByHash(contractHash: string): Promise<ContractEntity | null> {
    return this.repo.findOne({ where: { contractHash } });
  }

  async findByAddress(contractAddress: string): Promise<ContractEntity | null> {
    return this.repo.findOne({
      where: { contractAddress },
      order: { createdAt: 'DESC' },
    });
  }

  async update(id: string, input: UpdateContractInput): Promise<ContractEntity> {
    await this.repo.update(id, input);
    return this.findById(id) as Promise<ContractEntity>;
  }

  async findMany(
    page = 1,
    limit = 20,
    chain?: string,
    riskLevel?: RiskLevel,
  ): Promise<[ContractEntity[], number]> {
    const query = this.repo.createQueryBuilder('c')
      .orderBy('c.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (chain) query.andWhere('c.chain = :chain', { chain });
    if (riskLevel) query.andWhere('c.riskLevel = :riskLevel', { riskLevel });

    return query.getManyAndCount();
  }

  async countByStatus(): Promise<Record<ScanStatus, number>> {
    const results = await this.repo
      .createQueryBuilder('c')
      .select('c.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('c.status')
      .getRawMany();

    return results.reduce((acc, r) => {
      acc[r.status] = parseInt(r.count, 10);
      return acc;
    }, {} as Record<ScanStatus, number>);
  }
}
