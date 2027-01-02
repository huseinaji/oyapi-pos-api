import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { TxOptions } from '../../../common/base/base.service';
import { Item } from '../entities/item.entity';
import { StockLedgerEntryService } from './stock-ledger-entry.service';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { GET_BIN_INCLUDE } from '../utils/includes/bin.include';
import { FindOptions, Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import {
  LedgerDirection,
  LedgerReference,
} from '../utils/types/stock-ledger-entry.type';
import { type UserAuthPayload } from '../../auth/utils/auth.type';
import { UpdateItemDto } from '../dto/items/update-item.dto';
import { BaseItemDto } from '../dto/items/base-item.dto';
import { CreateItemDto } from '../dto/items/create-item.dto';
import { GET_ITEM_CATEGORY_INCLUDE } from '../utils/includes/item-category.include';
import { ItemStatus, ItemType } from '../utils/types/item.type';
import { Bin } from '../entities/bin.entity';
import { ItemBundleComponent } from '../entities/item-bundle-component.entity';
import { HandleSequelizeErrors } from '../../../common/decorator/db-err-handler';
import { GET_ITEMBUNDLECOMPONENT_INCLUDE } from '../utils/includes/item-bundle-component.include';
import { validateImageFileIdForAttachment } from '../../file-storage/utils/file-upload-policy';
import { FileStorage } from '../../file-storage/entities/file-storage.entity';
import { GET_USER_INCLUDE } from '../../user/utils/user.include';
import { QueryItemDto } from '../dto/items/query-item.dto';

@Injectable()
export class ItemService {
  constructor(
    @InjectModel(Item) protected model: typeof Item,
    @InjectModel(Bin) protected binModel: typeof Bin,
    @InjectModel(ItemBundleComponent)
    protected itemBundleComponentModel: typeof ItemBundleComponent,
    private readonly stockLedgerService: StockLedgerEntryService,
    private sequelize: Sequelize,
    @InjectModel(FileStorage) protected fileStorageModel: typeof FileStorage,
  ) { }

  private validateExisting(entity: Item | null, id?: string) {
    if (!entity) {
      throw new NotFoundException(`Item ${id} not found`);
    }
    return entity;
  }

  async getStock(id: string, options?: TxOptions): Promise<number> {
    return (
      (await this.binModel.findOne({ where: { itemId: id }, ...options }))
        ?.actualQty || 0
    );
  }

  private async createLedgerEntry(
    args: {
      dto: CreateItemDto;
      actor: UserAuthPayload;
      itemData: Item;
    },
    options?: TxOptions,
  ) {
    if (!args.dto.isMaintainStock || args.dto.type == ItemType.ITEM_BUNDLE)
      return true;

    await this.stockLedgerService.create(
      {
        createDto: {
          itemId: args.itemData.id,
          qty: args.dto.initialStock,
          ledgerDirection: LedgerDirection.IN,
          storeId: args.actor.store!.storeId,
          reference: LedgerReference.ITEM,
          referenceId: args.itemData.id,
        },
      },
      options,
    );
  }

  updateComponent(qty: number, componentId: string) {
    return this.itemBundleComponentModel.update(
      {
        qty,
      },
      {
        where: {
          id: componentId,
        },
      },
    );
  }

  private async createBulkItemBundleComponent(
    dto: CreateItemDto,
    itemData: Item,
    options?: TxOptions,
  ) {
    if (itemData.type !== ItemType.ITEM_BUNDLE) return;

    const data = dto.itemComponents;

    if (!data) throw new BadRequestException('Item component not found');

    const componentIds = data.map((component) => component.componentItemId);
    if (new Set(componentIds).size !== componentIds.length) {
      throw new BadRequestException(
        'componentItemId must be unique within itemComponents',
      );
    }

    const records = await Promise.all(
      data.map(async (d) => {
        const compItemData = await this.findOneForStore(d.componentItemId, itemData.storeId, options);
        if (compItemData.type !== ItemType.RAW_MATERIAL)
          throw new UnprocessableEntityException(
            'Only raw material item can be component item',
          );
        return { ...d, itemId: itemData.id };
      }),
    );

    return this.itemBundleComponentModel.bulkCreate(records, options);
  }

  @HandleSequelizeErrors()
  async create(data: CreateItemDto, actor: UserAuthPayload): Promise<Item> {
    const { initialStock, ...dto } = data;

    return await this.sequelize.transaction(async (t) => {
      const tx = { transaction: t };

      if (dto.imageFileId !== undefined && dto.imageFileId !== null) {
        await validateImageFileIdForAttachment(
          dto.imageFileId,
          this.fileStorageModel,
          tx,
        );
      }

      const itemData = await this.model.create(
        {
          ...dto,
          isMaintainStock:
            dto.type === ItemType.ITEM_BUNDLE ? false : dto.isMaintainStock,
          basePrice: dto.type === ItemType.RAW_MATERIAL ? 0 : dto.basePrice,
          sellingPrice:
            dto.type === ItemType.RAW_MATERIAL ? 0 : dto.sellingPrice,
          createdBy: actor.sub,
        },
        {
          ...tx,
          hooks: true,
        },
      );

      // * Selain item bundle diabaikan
      await this.createBulkItemBundleComponent(data, itemData, tx);

      // * selain maintain stock diabaikan
      await this.createLedgerEntry(
        {
          dto: data,
          actor,
          itemData,
        },
        tx,
      );

      return itemData;
    });
  }

  async findAndCountAll(
    query: Partial<QueryItemDto>,
    pagination?: PaginationDto,
    options?: TxOptions,
  ): Promise<{ rows: Item[]; count: number }> {
    const { q, ...filters } = query;
    const searchTerm = q?.trim();
    const where = searchTerm
      ? {
        ...filters,
        [Op.or]: [{ name: { [Op.iLike]: `%${searchTerm}%` } }],
      }
      : filters;

    return this.model.findAndCountAll({
      where,
      distinct: true,
      order: [['createdAt', 'DESC']],
      include: [
        GET_BIN_INCLUDE(),
        GET_ITEM_CATEGORY_INCLUDE(),
        {
          ...GET_ITEMBUNDLECOMPONENT_INCLUDE(),
          as: 'itemComponents',
        },
        GET_USER_INCLUDE(),
      ],
      ...(pagination?.getPagination() ?? {}),
      ...options,
    });
  }

  async findOne(id: string, options?: FindOptions): Promise<Item> {
    const result = await this.model.findByPk(id, {
      include: [
        GET_BIN_INCLUDE(),
        GET_ITEM_CATEGORY_INCLUDE(),
        {
          ...GET_ITEMBUNDLECOMPONENT_INCLUDE(),
          as: 'itemComponents',
        },
      ],
      ...options,
    });

    return this.validateExisting(result, id);
  }

  async findOneForStore(
    id: string,
    storeId: string,
    options?: FindOptions,
  ): Promise<Item> {
    const result = await this.model.findOne({
      ...options,
      where: { id, storeId },
      include: [
        GET_BIN_INCLUDE(),
        GET_ITEM_CATEGORY_INCLUDE(),
        {
          ...GET_ITEMBUNDLECOMPONENT_INCLUDE(),
          as: 'itemComponents',
        },
      ],
    });

    return this.validateExisting(result, id);
  }

  findAllSellableItem(storeId: string) {
    return this.model.findAll({
      where: {
        type: { [Op.ne]: ItemType.RAW_MATERIAL },
        status: ItemStatus.ACTIVE,
        storeId,
      },
      include: [GET_ITEMBUNDLECOMPONENT_INCLUDE()],
    });
  }

  async update(id: string, data: UpdateItemDto) {
    return this.sequelize.transaction(async (t) => {
      const tx = { transaction: t };
      const currentData = await this.findOne(id, tx);
      return this.applyUpdate(currentData, data, tx);
    });
  }

  async updateForStore(id: string, storeId: string, data: UpdateItemDto) {
    return this.sequelize.transaction(async (t) => {
      const tx = { transaction: t };
      const currentData = await this.findOneForStore(id, storeId, tx);
      return this.applyUpdate(currentData, data, tx);
    });
  }

  private async applyUpdate(
    currentData: Item, // sesuaikan dengan nama model kamu
    data: UpdateItemDto,
    tx: TxOptions,
  ) {
    const statusIsChanging =
      data.status !== undefined && data.status !== currentData.status;

    if (statusIsChanging && currentData.type === ItemType.RAW_MATERIAL) {
      throw new BadRequestException(
        'Raw material item status cannot be changed',
      );
    }

    Object.assign(currentData, data);

    if (currentData.changed('imageFileId')) {
      await validateImageFileIdForAttachment(
        currentData.imageFileId,
        this.fileStorageModel,
        tx,
      );
    }

    return currentData.save({ ...tx, hooks: true });
  }

  async remove(id: string) {
    const currentData = await this.findOne(id);
    return this.removeItem(currentData);
  }

  async removeForStore(id: string, storeId: string) {
    const currentData = await this.findOneForStore(id, storeId);
    return this.removeItem(currentData);
  }

  private async removeItem(currentData: Item) {
    if (currentData.type === ItemType.RAW_MATERIAL) {
      await this.validateDeleteItemBundleComponentUsed(currentData);
    }

    return currentData.destroy();
  }

  private async validateDeleteItemBundleComponentUsed(item: Item) {
    const itemComponents = await this.itemBundleComponentModel.findOne({
      where: {
        componentItemId: item.id,
      },
    });

    if (!itemComponents) return;

    throw new ConflictException(
      `item ${item.id} is being used by item bundle ${itemComponents.id}`,
    );
  }

  async getSellableItemByStore(
    storeId: string,
    options?: TxOptions,
  ): Promise<Item[]> {
    const result = await this.model.findAll({
      where: {
        storeId,
        status: ItemStatus.ACTIVE,
        type: ItemType.FINISHED_GOOD,
      },
      include: [GET_BIN_INCLUDE()],
      ...options,
    });

    return result;
  }

  async getPosSessionAvailableItem(
    storeId: string,
    options?: TxOptions,
  ): Promise<Item[]> {
    return this.model.findAll({
      where: {
        storeId,
        status: ItemStatus.ACTIVE,
        isMaintainStock: true,
        type: { [Op.ne]: ItemType.ITEM_BUNDLE },
      },
      include: [GET_BIN_INCLUDE()],
      ...options,
    });
  }
}
