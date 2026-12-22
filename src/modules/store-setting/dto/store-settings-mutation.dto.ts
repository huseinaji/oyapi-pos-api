import { ApiProperty } from "@nestjs/swagger";
import { IsBoolean, IsNumber, IsOptional, Min } from "class-validator";

export class StoreSettingsMutationDto {
  @ApiProperty({
    description: 'Whether to require closing stock count at the end of the day.',
  })
  @IsOptional()
  @IsBoolean()
  requireClosingStockCount: boolean;

  @ApiProperty({
    description: 'Whether to require opening cash at the opening cashier session',
  })
  @IsOptional()
  @IsBoolean()
  requireOpeningCash: boolean;

  @ApiProperty()
  @IsOptional()
  @IsBoolean()
  waSelforderEnabled: boolean;

  @ApiProperty()
  @IsOptional()
  @IsBoolean()
  allowNegativeStock: boolean;

  @ApiProperty()
  @IsOptional()
  @IsNumber()
  @Min(0)
  lowStockThreshold: number;
}
