import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { FilePurpose } from '../utils/types/file-upload.types';

export class UploadFileDto {
  @ApiProperty({
    enum: FilePurpose,
    example: FilePurpose.IMAGE,
    description: 'Purpose determines allowed MIME types and the maximum size.',
  })
  @IsEnum(FilePurpose)
  purpose: FilePurpose;
}
