import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsPhoneNumber,
  IsString,
} from 'class-validator';
import { StoreStatus } from "../../utils/store.types";

export class BaseStoreDto {
  @ApiProperty({ type: String, description: 'Store display name', example: 'Central Market' })
  @IsString()
  name: string;
  
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'ID of the file-storage record used as this store image',
  })
  @IsOptional()
  @IsString()
  imageFileId?: string | null;
  @ApiProperty({ type: String, description: 'Store street address', example: '123 Main Street, Jakarta' })
  @IsString()
  address: string;
  @ApiProperty({ type: String, description: 'Store contact phone number in international format', example: '+6281234567890' })
  @IsPhoneNumber()
  phone: string;
  @ApiProperty({ enum: StoreStatus, enumName: 'StoreStatus', description: 'Current store status' })
  @IsEnum(StoreStatus)
  status: StoreStatus;
}
