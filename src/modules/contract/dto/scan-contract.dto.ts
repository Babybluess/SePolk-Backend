import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  MinLength,
  MaxLength,
  Matches,
  IsEnum,
} from 'class-validator';
import { z } from 'zod';

/** Supported chains for contract scanning */
export enum SupportedChain {
  MOONBEAM = 'moonbeam',
  ASTAR = 'astar',
  ACALA = 'acala',
  HYDRADX = 'hydradx',
  POLKADOT = 'polkadot',
}

/**
 * DTO for initiating a smart contract scan.
 * At least one of sourceCode or contractAddress must be provided.
 */
export class ScanContractDto {
  @ApiPropertyOptional({
    description: 'Solidity source code to analyze',
    example: 'pragma solidity ^0.8.0; contract MyToken { ... }',
  })
  @IsOptional()
  @IsString()
  @MinLength(10, { message: 'Source code too short' })
  @MaxLength(500_000, { message: 'Source code exceeds 500KB limit' })
  sourceCode?: string;

  @ApiPropertyOptional({
    description: 'On-chain contract address to analyze (0x...)',
    example: '0x1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b',
  })
  @IsOptional()
  @IsString()
  @Matches(/^0x[a-fA-F0-9]{40}$/, { message: 'Invalid contract address format' })
  contractAddress?: string;

  @ApiPropertyOptional({
    description: 'Human-readable name for the contract',
    example: 'UniswapV3Pool.sol',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  contractName?: string;

  @ApiPropertyOptional({
    enum: SupportedChain,
    default: SupportedChain.MOONBEAM,
    description: 'Target parachain for analysis context',
  })
  @IsOptional()
  @IsEnum(SupportedChain)
  chain?: SupportedChain = SupportedChain.MOONBEAM;
}

/** Zod schema for runtime validation (used in queue workers) */
export const ScanContractSchema = z.object({
  sourceCode: z.string().min(10).max(500_000).optional(),
  contractAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional(),
  contractName: z.string().max(100).optional(),
  chain: z.nativeEnum(SupportedChain).default(SupportedChain.MOONBEAM),
}).refine(
  (data) => data.sourceCode || data.contractAddress,
  { message: 'Either sourceCode or contractAddress must be provided' },
);

export type ScanContractInput = z.infer<typeof ScanContractSchema>;
