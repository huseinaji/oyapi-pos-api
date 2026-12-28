import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class SearchQueryDto {
  @ApiProperty({
    required: false,
    description:
      'Query search untuk utilitas dan fleksibilitas resource berdasarkan field / child table',
  })
  @IsOptional()
  @IsString()
  q?: string;
}
