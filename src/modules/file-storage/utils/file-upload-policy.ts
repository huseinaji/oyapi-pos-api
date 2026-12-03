import { UnprocessableEntityException } from '@nestjs/common';
import { GET_ENV_VARIABLE } from '../../../common/utils';
import { FileStorage } from '../entities/file-storage.entity';
import {
  FileMimeTypeDefinition,
  FileMimeTypeGroups,
  FilePurpose,
  FilePurposeUploadPolicy,
  FileStorageStatus,
} from './types/file-upload.types';
import { ModelStatic } from 'sequelize';
import { TxOptions } from '../../../common/base/base.service';

const parsePositiveInteger = (key: string, defaultValue: string): number => {
  const value = Number(GET_ENV_VARIABLE(key, defaultValue));

  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${key} must be a positive integer`);
  }

  return value;
};

export const MAX_IMAGE_FILE_SIZE_BYTES = 512 * 1024;
export const MAX_DOCUMENT_FILE_SIZE_BYTES = 1024 * 1024;
export const MAX_FILE_SIZE_BYTES = Math.max(
  MAX_IMAGE_FILE_SIZE_BYTES,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
);
// The parser needs a limit before multipart fields such as `purpose` are read.
export const FILE_UPLOAD_MULTIPART_LIMITS = {
  fileSize: MAX_FILE_SIZE_BYTES,
  files: 1,
  fields: 1,
  parts: 2,
};

export const FILE_UPLOAD_RATE_LIMIT = parsePositiveInteger(
  'FILE_UPLOAD_RATE_LIMIT_PER_MINUTE',
  '10',
);

export const FILE_UPLOAD_RATE_TTL_MS = 60_000;

export const FILE_MIME_TYPE_GROUPS = {
  images: [
    { mimeType: 'image/jpeg', extension: 'jpg' },
    { mimeType: 'image/png', extension: 'png' },
  ],
  documents: [{ mimeType: 'application/pdf', extension: 'pdf' }],
} as const satisfies FileMimeTypeGroups;

const allFileTypes = Object.values(FILE_MIME_TYPE_GROUPS).flat();
const fileTypesByMimeType: Map<string, FileMimeTypeDefinition> = new Map(
  allFileTypes.map((fileType): [string, FileMimeTypeDefinition] => [
    fileType.mimeType,
    fileType,
  ]),
);

const defaultAllowedMimeTypes = allFileTypes
  .map(({ mimeType }) => mimeType)
  .join(',');

const configuredAllowedMimeTypes = GET_ENV_VARIABLE(
  'FILE_UPLOAD_ALLOWED_MIME_TYPES',
  defaultAllowedMimeTypes,
)
  .split(',')
  .map((mimeType) => mimeType.trim())
  .filter(Boolean);

const configuredFileTypes: FileMimeTypeDefinition[] = [];
for (const mimeType of configuredAllowedMimeTypes) {
  const fileType = fileTypesByMimeType.get(mimeType);
  if (!fileType) {
    throw new Error(
      `Unsupported FILE_UPLOAD_ALLOWED_MIME_TYPES value: ${mimeType}`,
    );
  }

  configuredFileTypes.push(fileType);
}

export const ALLOWED_FILE_TYPES: ReadonlyMap<string, FileMimeTypeDefinition> =
  new Map(
    configuredFileTypes.map((fileType): [string, FileMimeTypeDefinition] => [
      fileType.mimeType,
      fileType,
    ]),
  );

const getConfiguredMimeTypes = (
  fileTypes: readonly FileMimeTypeDefinition[],
): readonly string[] =>
  fileTypes
    .map(({ mimeType }) => mimeType)
    .filter((mimeType) => ALLOWED_FILE_TYPES.has(mimeType));

export const FILE_UPLOAD_POLICY_BY_PURPOSE: Record<
  FilePurpose,
  FilePurposeUploadPolicy
> = {
  [FilePurpose.IMAGE]: {
    maxSizeBytes: MAX_IMAGE_FILE_SIZE_BYTES,
    allowedMimeTypes: getConfiguredMimeTypes(FILE_MIME_TYPE_GROUPS.images),
  },
  [FilePurpose.DOCUMENT]: {
    maxSizeBytes: MAX_DOCUMENT_FILE_SIZE_BYTES,
    allowedMimeTypes: getConfiguredMimeTypes(FILE_MIME_TYPE_GROUPS.documents),
  },
};

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const ALLOWED_MIME_TYPES_PATTERN = new RegExp(
  `^(?:${[...ALLOWED_FILE_TYPES.keys()].map(escapeRegExp).join('|')})$`,
);

export async function validateImageFileIdForAttachment(
  fileStorageId: string | null | undefined,
  fileModel: ModelStatic<FileStorage>,
  tx?: TxOptions,
) {
  if (fileStorageId == null) return;

  const file = await fileModel.findOne({
    where: { id: fileStorageId, purpose: FilePurpose.IMAGE },
    ...tx,
  });

  if (!file) {
    throw new UnprocessableEntityException(
      `imageFileId must reference a file with purpose "image"`,
    );
  }
  file.status = FileStorageStatus.ATTACHED;
  return await file.save(tx);
}
