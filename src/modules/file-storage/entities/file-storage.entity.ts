import {
  BelongsTo,
  Column,
  DataType,
  ForeignKey,
  PrimaryKey,
  Table,
} from 'sequelize-typescript';
import { BaseModel } from '../../../common/base/base-model';
import { User } from '../../user/entities/user.entity';
import { FilePurpose, FileStorageStatus } from '../utils/types/file-upload.types';

@Table({
  tableName: 'file_storages',
  timestamps: true,
})
export class FileStorage extends BaseModel {
  @PrimaryKey
  @Column({ type: DataType.STRING, defaultValue: Bun.randomUUIDv7() })
  declare id: string;

  @ForeignKey(() => User)
  @Column({
    type: DataType.STRING(26),
    allowNull: true,
  })
  declare userId: string | null;

  @Column({
    type: DataType.STRING(),
    allowNull: false,
  })
  declare purpose: FilePurpose;

  @BelongsTo(() => User, {
    onUpdate: 'CASCADE',
    onDelete: 'SET NULL',
  })
  declare user: User | null;

  @Column({
    type: DataType.TEXT,
    allowNull: false,
  })
  declare objectKey: string;

  @Column({
    type: DataType.STRING,
    allowNull: false,
  })
  declare mimeType: string;

  @Column({
    type: DataType.STRING,
    allowNull: false,
    defaultValue: FileStorageStatus.TEMPORARY
  })
  declare status: FileStorageStatus;
}
