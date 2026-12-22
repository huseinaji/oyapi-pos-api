import { Injectable, NotFoundException } from '@nestjs/common';
import { StoreSettings } from './entities/store-settings.entity';
import { InjectModel } from '@nestjs/sequelize';
import { StoreSettingsMutationDto } from './dto/store-settings-mutation.dto';
import { CacheService } from '../../infrastructure/redis-provider/redis-cache.service';
import { Attributes, InferAttributes } from 'sequelize';

@Injectable()
export class StoreSettingService {
  constructor(
    @InjectModel(StoreSettings)
    protected storeSettingsModel: typeof StoreSettings,
    private readonly cacheService: CacheService,
  ) {}

  private getStoreSettingsCacheKey(storeId: string) {
    return `store-settings:${storeId}`;
  }

  async updateStoreSettings(storeId: string, data: StoreSettingsMutationDto) {
    const existingData = await this.storeSettingsModel.findOne({
      where: { storeId },
    });

    if (!existingData) throw new NotFoundException('Store settings not found');

    const result = await existingData.update({
      ...data,
    });

    // hilangkan cache yang ada
    await this.invalidateStoreCache(storeId);

    return result;
  }

  async getStoreSettings(storeId: string): Promise<InferAttributes<StoreSettings>> {
    const cacheKey = this.getStoreSettingsCacheKey(storeId);

    const cacheData = await this.cacheService.get<InferAttributes<StoreSettings>>(cacheKey);

    if (cacheData && cacheData !== null) {
      return cacheData;
    }

    const result = await this.storeSettingsModel.findOne({
      where: {
        storeId,
      },
    });

    if (!result) throw new NotFoundException('Store settings not found');

    await this.cacheService.set(cacheKey, JSON.stringify(result), 3600);
    return result;
  }

  private async invalidateStoreCache(storeId: string) {
    const cacheKey = this.getStoreSettingsCacheKey(storeId);
    await this.cacheService.del(cacheKey);
    return true;
  }
}
