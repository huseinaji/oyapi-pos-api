import { BaseModel } from "@common/base/base-model";
import { BelongsTo, Column, DataType, ForeignKey, Table } from "sequelize-typescript";
import { Store } from "../../store/entities/store.entity";

@Table({
  timestamps: true,
})
export class StoreSettings extends BaseModel {
  @ForeignKey(() => Store)
  @Column({ type: DataType.STRING, allowNull: false })
  declare storeId: string;

  @BelongsTo(() => Store)
  declare store: Store;
  // kasir
  @Column({
    type: DataType.BOOLEAN,
    defaultValue: true,
  })
  declare requireClosingStockCount: boolean;
  @Column({
    type: DataType.BOOLEAN,
    defaultValue: true,
  })
  declare requireOpeningCash: boolean;
  @Column({
    type: DataType.BOOLEAN,
    defaultValue: true,
  })
  declare waSelforderEnabled: boolean;

  // inventory
  @Column({
    type: DataType.BOOLEAN,
    defaultValue: false,
  })
  declare allowNegativeStock: boolean;

  @Column({
    type: DataType.BOOLEAN,
    defaultValue: 0,
  })
  declare lowStockThreshold: number;
}
