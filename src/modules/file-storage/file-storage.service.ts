import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { ulid } from 'ulid';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { S3ProviderService } from '../../infrastructure/s3-provider/s3-provider.service';
import { CreateFileStorageDto } from './dto/create-file-storage.dto';
import { QueryFileStorageDto } from './dto/query-file-storage.dto';
import { UpdateFileStorageDto } from './dto/update-file-storage.dto';
import { FileStorage } from './entities/file-storage.entity';
import {
  FilePurpose,
  FileStorageStatus,
  ValidatedFileUpload,
} from './utils/types/file-upload.types';
import { GET_USER_INCLUDE } from '../user/utils/user.include';
import { Op } from 'sequelize';
import dayjs from 'dayjs';
import { Cron, CronExpression } from '@nestjs/schedule';

@Injectable()
export class FileStorageService {
  private readonly logger = new Logger(FileStorageService.name);

  constructor(
    @InjectModel(FileStorage)
    private readonly model: typeof FileStorage,
    private readonly s3Provider: S3ProviderService,
  ) {}

  async uploadFile(
    userId: string,
    purpose: FilePurpose,
    file: ValidatedFileUpload,
  ): Promise<FileStorage> {
    const fileId = ulid();
    const objectKey = `uploads/${userId}/${fileId}.${file.extension}`;

    await this.s3Provider.uploadFile(objectKey, file.buffer, file.mimeType, {
      userId,
      fileId,
    });

    try {
      return await this.model.create({
        id: fileId,
        userId,
        purpose,
        objectKey,
        mimeType: file.mimeType,
        status: 'uploaded',
      });
    } catch (error) {
      try {
        await this.s3Provider.deleteFile(objectKey);
      } catch (cleanupError) {
        this.logger.error(
          `Failed to clean up S3 object after metadata creation failed: ${objectKey}`,
          cleanupError,
        );
      }

      throw error;
    }
  }

  create(
    createDto: CreateFileStorageDto,
    userId: string,
  ): Promise<FileStorage> {
    return this.model.create({ ...createDto, userId });
  }

  findAndCountAll(
    userId: string,
    queryDto: QueryFileStorageDto,
    pagination?: PaginationDto,
  ) {
    return this.model.findAndCountAll({
      where: { userId, ...queryDto },
      include: [GET_USER_INCLUDE()],
      order: [['createdAt', 'DESC']],
      ...(pagination?.getPagination() ?? {}),
    });
  }

  async findOneForUser(id: string, userId: string): Promise<FileStorage> {
    const fileStorage = await this.model.findOne({
      where: { id, userId },
      include: [GET_USER_INCLUDE()],
    });

    if (!fileStorage) {
      throw new NotFoundException('File storage not found');
    }

    return fileStorage;
  }
  async findOne(id: string): Promise<FileStorage> {
    const fileStorage = await this.model.findOne({
      where: { id },
      include: [GET_USER_INCLUDE()],
    });

    if (!fileStorage) {
      throw new NotFoundException('File storage not found');
    }

    return fileStorage;
  }

  async update(
    id: string,
    userId: string,
    updateDto: UpdateFileStorageDto,
  ): Promise<FileStorage> {
    const hasValue = Object.values(updateDto).some(
      (value) => value !== undefined,
    );

    if (!hasValue) {
      throw new BadRequestException('Request body cannot be empty');
    }

    const fileStorage = await this.findOneForUser(id, userId);
    await fileStorage.update(updateDto);
    return fileStorage;
  }

  /**
   * Get presigned download URL for a file
   */
  async getPresignedDownloadUrl(
    id: string,
    expiresIn?: number,
  ): Promise<string> {
    const fileStorage = await this.findOne(id);
    return this.s3Provider.getPresignedDownloadUrl(
      fileStorage.objectKey,
      expiresIn,
    );
  }

  /**
   * Get presigned upload URL for a file
   */
  async getPresignedUploadUrl(
    id: string,
    userId: string,
    contentType?: string,
    expiresIn?: number,
  ): Promise<string> {
    const fileStorage = await this.findOneForUser(id, userId);
    return this.s3Provider.getPresignedUploadUrl(
      fileStorage.objectKey,
      contentType,
      expiresIn,
    );
  }

  /**
   * Upload file content to S3
   */
  async uploadFileContent(
    fileId: string,
    userId: string,
    content: Buffer,
    contentType?: string,
  ): Promise<void> {
    const fileStorage = await this.findOneForUser(fileId, userId);
    await this.s3Provider.uploadFile(
      fileStorage.objectKey,
      content,
      contentType,
    );
  }

  /**
   * Download file content from S3
   */
  async downloadFileContent(fileId: string): Promise<Buffer> {
    const fileStorage = await this.findOne(fileId);
    return this.s3Provider.downloadFile(fileStorage.objectKey);
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async cleanupTemporaryFiles(): Promise<void> {
    const twentyFourHoursAgo = dayjs().subtract(1, 'day').toDate();

    // 1. Ambil batch file temporary yang sudah > 24 jam (1 query SELECT)
    const expiredFiles = await this.model.findAll({
      where: {
        status: FileStorageStatus.TEMPORARY,
        createdAt: { [Op.lt]: twentyFourHoursAgo },
      },
      attributes: ['id', 'objectKey'], // Ambil kolom yang dibutuhkan saja
      limit: 100, // Batasi per batch agar tidak timeout / memory spike
    });

    if (expiredFiles.length === 0) {
      return;
    }

    // 2. Hapus file di S3 secara paralel dan catat ID yang berhasil dihapus
    const deletedIds: string[] = [];

    await Promise.allSettled(
      expiredFiles.map(async (file) => {
        await this.s3Provider.deleteFile(file.objectKey);
        deletedIds.push(file.id);
      }),
    );

    // 3. Bulk delete dari database dalam 1 query saja (menghindari N+1 DELETE)
    if (deletedIds.length > 0) {
      await this.model.destroy({
        where: {
          id: { [Op.in]: deletedIds },
        },
      });
    }
  }
}
