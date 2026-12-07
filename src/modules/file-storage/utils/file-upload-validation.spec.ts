import { FileTypeValidator, MaxFileSizeValidator } from '@nestjs/common';
import { describe, expect, it } from 'bun:test';
import type { ModelStatic } from 'sequelize';
import {
  ALLOWED_MIME_TYPES_PATTERN,
  FILE_UPLOAD_POLICY_BY_PURPOSE,
  MAX_FILE_SIZE_BYTES,
  validateImageFileIdForAttachment,
} from './file-upload-policy';
import { FilePurpose } from './types/file-upload.types';
import { FileStorage } from '../entities/file-storage.entity';

describe('file upload validation', () => {
  it('accepts a supported file based on its content signature', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
      'base64',
    );
    const file = { buffer: png, mimetype: 'text/plain' };
    const validator = new FileTypeValidator({
      fileType: ALLOWED_MIME_TYPES_PATTERN,
      overrideMimeType: true,
    });

    expect(await validator.isValid(file)).toBe(true);
    expect(file.mimetype).toBe('image/png');
  });

  it('rejects unsupported content even when it is a non-empty file', async () => {
    const validator = new FileTypeValidator({
      fileType: ALLOWED_MIME_TYPES_PATTERN,
      overrideMimeType: true,
    });

    expect(
      await validator.isValid({
        buffer: Buffer.from('not an allowed file type'),
        mimetype: 'image/png',
      }),
    ).toBe(false);
  });

  it('accepts files up to the configured size and rejects larger files', () => {
    const validator = new MaxFileSizeValidator({
      maxSize: MAX_FILE_SIZE_BYTES + 1,
    });

    expect(validator.isValid({ size: MAX_FILE_SIZE_BYTES })).toBe(true);
    expect(validator.isValid({ size: MAX_FILE_SIZE_BYTES + 1 })).toBe(false);
  });

  it('applies the requested size and MIME policies by purpose', () => {
    const imagePolicy = FILE_UPLOAD_POLICY_BY_PURPOSE[FilePurpose.IMAGE];
    const documentPolicy = FILE_UPLOAD_POLICY_BY_PURPOSE[FilePurpose.DOCUMENT];

    expect(imagePolicy.maxSizeBytes).toBe(512 * 1024);
    expect(documentPolicy.maxSizeBytes).toBe(1024 * 1024);
    expect(imagePolicy.allowedMimeTypes).toContain('image/png');
    expect(imagePolicy.allowedMimeTypes).not.toContain('application/pdf');
    expect(documentPolicy.allowedMimeTypes).toContain('application/pdf');
    expect(documentPolicy.allowedMimeTypes).not.toContain('image/png');
  });

  it('allows clearing an image reference without looking up a file', async () => {
    let lookupCount = 0;
    const fileModel: Pick<ModelStatic<FileStorage>, 'findOne'> = {
      findOne: async () => {
        lookupCount += 1;
        return null;
      },
    };

    await validateImageFileIdForAttachment(null, fileModel);
    await validateImageFileIdForAttachment(undefined, fileModel);

    expect(lookupCount).toBe(0);
  });

  it('only accepts file records whose purpose is image', async () => {
    let lookupWhere: unknown;
    const fileModel: Pick<ModelStatic<FileStorage>, 'findOne'> = {
      findOne: async (options) => {
        lookupWhere = options?.where;
        return null;
      },
    };

    await expect(validateImageFileIdForAttachment('file-id', fileModel)).rejects.toThrow(
      'imageFileId must reference a file with purpose "image"',
    );
    expect(lookupWhere).toEqual({
      id: 'file-id',
      purpose: FilePurpose.IMAGE,
    });
  });
});
