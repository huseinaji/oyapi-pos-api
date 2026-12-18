import { Module } from '@nestjs/common';
import { StoreService } from './store.service';
import { StoreController } from './controllers/store.controller';
import { SequelizeModule } from '@nestjs/sequelize';
import { Store } from './entities/store.entity';
import { StoreMember } from './entities/store-member.entity';
import { PointOfSaleModule } from '../point-of-sale/point-of-sale.module';
import { StorePOSController } from './controllers/store-pos.controller';
import { StoreStockController } from './controllers/store-stock.controller';
import { InventoryModule } from '../inventory/inventory.module';
import { StoreItemController } from './controllers/store-item.controller';
import { StoreInvoiceController } from './controllers/store-invoice.controller';
import { StorePosSessionController } from './controllers/store-pos-session.controller';
import { FileStorage } from '../file-storage/entities/file-storage.entity';
import { StoreSettings } from '../store-setting/entities/store-settings.entity';
import { StoreSettingModule } from '../store-setting/store-setting.module';

@Module({
  imports: [
    SequelizeModule.forFeature([
      Store,
      StoreMember,
      FileStorage,
      StoreSettings,
    ]),
    PointOfSaleModule,
    InventoryModule,
    StoreSettingModule,
  ],
  controllers: [
    StoreController,
    StorePOSController,
    StoreStockController,
    StoreItemController,
    StoreInvoiceController,
    StorePosSessionController,
  ],
  providers: [StoreService],
})
export class StoreModule {}
