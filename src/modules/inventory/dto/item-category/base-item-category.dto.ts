import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class BaseItemCategoryDto {
  @IsString()
  id: string;

  @ApiProperty()
  @IsString()
  name: string;

  @ApiProperty()
  @IsString()
  storeId: string;
}
