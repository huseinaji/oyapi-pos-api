export interface FileMimeTypeDefinition {
  mimeType: string;
  extension: string;
}

export type FileMimeTypeGroups = Readonly<
  Record<string, readonly FileMimeTypeDefinition[]>
>;

export interface FilePurposeUploadPolicy {
  maxSizeBytes: number;
  allowedMimeTypes: readonly string[];
}

export interface ValidatedFileUpload {
  buffer: Buffer;
  mimeType: string;
  extension: string;
}

export enum FilePurpose {
  IMAGE = 'image',
  DOCUMENT = 'document',
}


export enum FileStorageStatus {
  TEMPORARY = 'temporary',
  ATTACHED = 'attached',
}