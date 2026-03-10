import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsEnum, Matches } from 'class-validator';
import { z } from 'zod';
import { SupportedChain } from '../../contract/dto/scan-contract.dto';

export class ScanTokenDto {
  @ApiProperty({
    description: 'Token contract address',
    example: '0x1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b',
  })
  @IsString()
  @Matches(/^0x[a-fA-F0-9]{40}$/, { message: 'Invalid token address format' })
  address: string;

  @ApiPropertyOptional({
    enum: SupportedChain,
    default: SupportedChain.MOONBEAM,
  })
  @IsOptional()
  @IsEnum(SupportedChain)
  chain?: SupportedChain = SupportedChain.MOONBEAM;

  @ApiPropertyOptional({ description: 'Force re-scan even if cached result exists' })
  @IsOptional()
  forceRescan?: boolean;
}

export const ScanTokenSchema = z.object({
  address: z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'Invalid token address'),
  chain: z.nativeEnum(SupportedChain).default(SupportedChain.MOONBEAM),
  forceRescan: z.boolean().default(false),
});

export type ScanTokenInput = z.infer<typeof ScanTokenSchema>;
