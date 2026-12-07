import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  InternalServerErrorException,
  MaxFileSizeValidator,
  Param,
  PayloadTooLargeException,
  ParseFilePipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UnsupportedMediaTypeException,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { SessionFree } from '../../common/decorator/decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-fastify/multipart';
import type { UploadedMultipartFile } from '@nestjs/platform-fastify/multipart';
import { QueryFileStorageDto } from './dto/query-file-storage.dto';
import { UpdateFileStorageDto } from './dto/update-file-storage.dto';
import { UploadFileDto } from './dto/upload-file.dto';
import { FileStorageService } from './file-storage.service';
import {
  ALLOWED_FILE_TYPES,
  ALLOWED_MIME_TYPES_PATTERN,
  FILE_UPLOAD_MULTIPART_LIMITS,
  FILE_UPLOAD_POLICY_BY_PURPOSE,
  FILE_UPLOAD_RATE_LIMIT,
  FILE_UPLOAD_RATE_TTL_MS,
  MAX_FILE_SIZE_BYTES,
} from './utils/file-upload-policy';

@SessionFree()
@ApiTags('File storage')
@Controller({ path: 'file-storage', version: '1' })
export class FileStorageController {
  constructor(private readonly fileStorageService: FileStorageService) {}

  @Get(':id/view-url')
  @ApiOperation({
    summary: 'Get a short-lived URL to view my file',
    description:
      'Returns a short-lived presigned URL for an uploaded file owned by the authenticated user.',
  })
  @ApiOkResponse({ description: 'The presigned file URL and its expiry.' })
  async getViewUrl(@Param('id') id: string) {
    const expiresIn = 300;
    const url = await this.fileStorageService.getPresignedDownloadUrl(
      id,
      expiresIn,
    );

    return { url, expiresIn };
  }

  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['purpose', 'file'],
      properties: {
        purpose: {
          type: 'string',
          enum: ['image', 'document'],
          description: 'Send purpose before the file part.',
        },
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: FILE_UPLOAD_MULTIPART_LIMITS,
    }),
  )
  @Throttle({
    default: {
      limit: FILE_UPLOAD_RATE_LIMIT,
      ttl: FILE_UPLOAD_RATE_TTL_MS,
    },
  })
  @ApiOperation({
    summary: 'Upload a small file through the API',
    description:
      'Validates file size and detected content type, then stores the file in S3.',
  })
  @ApiCreatedResponse({ description: 'The uploaded file metadata.' })
  async upload(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_FILE_SIZE_BYTES + 1 }),
          new FileTypeValidator({
            fileType: ALLOWED_MIME_TYPES_PATTERN,
            overrideMimeType: true,
          }),
        ],
      }),
    )
    file: UploadedMultipartFile,
    @Body() dto: UploadFileDto,
    @Req() req: FastifyRequest,
  ) {
    const purposePolicy = FILE_UPLOAD_POLICY_BY_PURPOSE[dto.purpose];
    if (!purposePolicy) {
      throw new BadRequestException('Unsupported file purpose');
    }

    if (!file.buffer) {
      throw new InternalServerErrorException(
        'File interceptor did not provide an in-memory buffer',
      );
    }

    const allowedType = ALLOWED_FILE_TYPES.get(file.mimetype);
    if (!allowedType) {
      throw new InternalServerErrorException(
        'Validated file MIME type is missing from the allowlist',
      );
    }

    if (file.size > purposePolicy.maxSizeBytes) {
      throw new PayloadTooLargeException(
        `Files with purpose "${dto.purpose}" must not exceed ${purposePolicy.maxSizeBytes} bytes`,
      );
    }

    if (!purposePolicy.allowedMimeTypes.includes(file.mimetype)) {
      throw new UnsupportedMediaTypeException(
        `MIME type ${file.mimetype} is not allowed for purpose "${dto.purpose}"`,
      );
    }

    return this.fileStorageService.uploadFile(
      req.user.userPayload.sub,
      dto.purpose,
      {
        buffer: file.buffer,
        mimeType: file.mimetype,
        extension: allowedType.extension,
      },
    );
  }

  @Get()
  @ApiOperation({
    summary: 'List my files',
    description:
      'Lists file metadata owned by the authenticated user with optional filters and pagination.',
  })
  @ApiOkResponse({ description: 'The matching file metadata.' })
  findAll(
    @Query() query: QueryFileStorageDto,
    @Query() pagination: PaginationDto = new PaginationDto(),
    @Req() req: FastifyRequest,
  ) {
    return this.fileStorageService.findAndCountAll(
      req.user.userPayload.sub,
      query,
      pagination,
    );
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get my file metadata',
    description:
      'Returns a file record only when it belongs to the authenticated user.',
  })
  @ApiOkResponse({ description: 'The requested file metadata.' })
  findOne(@Param('id') id: string, @Req() req: FastifyRequest) {
    return this.fileStorageService.findOneForUser(id, req.user.userPayload.sub);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update my file metadata',
    description:
      'Updates a file record only when it belongs to the authenticated user.',
  })
  @ApiOkResponse({ description: 'The updated file metadata.' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateFileStorageDto,
    @Req() req: FastifyRequest,
  ) {
    return this.fileStorageService.update(id, req.user.userPayload.sub, dto);
  }
}
