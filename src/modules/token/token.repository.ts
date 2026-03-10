import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TokenEntity, TokenScanStatus } from './entities/token.entity';

export interface CreateTokenInput {
  address: string;
  chain: string;
  jobId?: string;
}

export interface UpdateTokenInput {
  status?: TokenScanStatus;
  name?: string;
  symbol?: string;
  riskScore?: number;
  rugPullProbability?: number;
  liquiditySafety?: number;
  top10HoldingsPct?: number;
  holderCount?: number;
  buyTax?: number;
  sellTax?: number;
  isMintable?: boolean;
  isRenounced?: boolean;
  isHoneypot?: boolean;
  liquidityLocked?: boolean;
  aiAnalysis?: Record<string, any>;
  errorMessage?: string;
}

@Injectable()
export class TokenRepository {
  constructor(
    @InjectRepository(TokenEntity)
    private readonly repo: Repository<TokenEntity>,
  ) {}

  async upsert(input: CreateTokenInput): Promise<TokenEntity> {
    const existing = await this.repo.findOne({ where: { address: input.address } });
    if (existing) {
      await this.repo.update(existing.address, {
        status: TokenScanStatus.PENDING,
        jobId: input.jobId,
      });
      return this.findByAddress(input.address) as Promise<TokenEntity>;
    }
    const entity = this.repo.create({ ...input, status: TokenScanStatus.PENDING });
    return this.repo.save(entity);
  }

  async findByAddress(address: string): Promise<TokenEntity | null> {
    return this.repo.findOne({ where: { address } });
  }

  async update(address: string, input: UpdateTokenInput): Promise<TokenEntity> {
    await this.repo.update(address, input);
    return this.findByAddress(address) as Promise<TokenEntity>;
  }

  async findMany(
    page = 1,
    limit = 20,
    chain?: string,
  ): Promise<[TokenEntity[], number]> {
    const query = this.repo.createQueryBuilder('t')
      .where('t.status = :status', { status: TokenScanStatus.COMPLETED })
      .orderBy('t.updatedAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (chain) query.andWhere('t.chain = :chain', { chain });

    return query.getManyAndCount();
  }
}
