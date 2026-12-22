import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { StoreSettingService } from './store-setting.service';
import { StoreSettings } from './entities/store-settings.entity';

@Module({
  imports: [SequelizeModule.forFeature([StoreSettings])],
  providers: [StoreSettingService],
  exports: [StoreSettingService],
})
export class StoreSettingModule {}
