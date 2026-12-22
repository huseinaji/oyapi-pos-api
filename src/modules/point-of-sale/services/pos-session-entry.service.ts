import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { PosSessionEntry } from '../entities/pos-session-entry.entity';
import { PosSessionEntryStatus } from '../utils/pos.type';
import { CreatePosSessionEntryItemDto } from '../dto/pos-session-entry-item/create-pos-session-entry-item.dto';
import { PosSessionEntryItem } from '../entities/pos-session-entry-item.entity';
import { Sequelize } from 'sequelize-typescript';
import { TxOptions } from '@common/base/base.service';
import { PaginationDto } from '@common/dto/pagination.dto';
import { QueryPosSessionEntryDto } from '../dto/pos-session-entry/query-pos-session-entry.dto';
import { ItemService } from '../../inventory/services/item.service';
import { HandleSequelizeErrors } from '@common/decorator/db-err-handler';
import { GET_STORE_INCLUDE } from '../../store/utils/store.include';
import { GET_POSSESSION_ENTRY_ITEM_INCLUDE } from '../utils/pos-session-entry-item.include';
import { BinService } from '../../inventory/services/bin.service';
import { Item } from '../../inventory/entities/item.entity';
import { GET_USER_INCLUDE } from '../../user/utils/user.include';
import { StockLedgerEntryService } from '../../inventory/services/stock-ledger-entry.service';
import {
  LedgerDirection,
  LedgerReference,
} from '../../inventory/utils/types/stock-ledger-entry.type';
import { CacheService } from '../../../infrastructure/redis-provider/redis-cache.service';
import { SalesInvoice } from '../entities/sales-invoice.entity';
import { PaymentMethod } from '../utils/pos.type';
import { ClosePosSessionEntryDto } from '../dto/pos-session-entry/close-pos-session.dto';
import { InferAttributes } from 'sequelize';
import { StoreSettingService } from '../../store-setting/store-setting.service';

const SESSION_TOTALS_CACHE_TTL_SECONDS = 5 * 60;

export type PosSessionStockRequirement = {
  itemId: string;
  qty: number;
  validateAvailable: boolean;
};

export type PosSessionWithSummary = InferAttributes<PosSessionEntry> & {
  cash: number;
  qris: number;
  grandTotal: number;
};

@Injectable()
export class PosSessionEntryService {
  constructor(
    @InjectModel(PosSessionEntry) private model: typeof PosSessionEntry,
    @InjectModel(PosSessionEntryItem)
    private readonly posSessionEntryItemModel: typeof PosSessionEntryItem,
    private readonly itemService: ItemService,
    private readonly binService: BinService,
    private readonly sequelize: Sequelize,
    private readonly stockLedgerEntryService: StockLedgerEntryService,
    private readonly cacheService: CacheService,
    @InjectModel(SalesInvoice)
    private readonly salesInvoiceModel: typeof SalesInvoice,
    private readonly storeSettingService: StoreSettingService,
  ) {}

  private sessionTotalsCacheKey(sessionId: string) {
    return `pos-session:${sessionId}:total-amount`;
  }

  private async calculateSessionTotals(sessionId: string) {
    const invoices = (await this.salesInvoiceModel.findAll({
      attributes: [
        'paymentMethod',
        [
          this.sequelize.fn('SUM', this.sequelize.col('total_amount')),
          'totalAmount',
        ],
      ],
      where: {
        posSessionId: sessionId,
        deletedAt: null,
      },
      group: ['paymentMethod'],
      raw: true,
    })) as unknown as Array<{
      paymentMethod: PaymentMethod;
      totalAmount: string | number;
    }>;

    const totals = { cash: 0, qris: 0, grandTotal: 0 };
    for (const invoice of invoices) {
      const amount = Number(invoice.totalAmount) || 0;
      if (invoice.paymentMethod === PaymentMethod.CASH) totals.cash = amount;
      if (invoice.paymentMethod === PaymentMethod.QRIS) totals.qris = amount;
    }
    totals.grandTotal = totals.cash + totals.qris;
    return totals;
  }

  async getSessionTotals(sessionId: string) {
    const key = this.sessionTotalsCacheKey(sessionId);
    let cached = await this.cacheService.getHash(key);
    if (!cached) {
      const totals = await this.calculateSessionTotals(sessionId);
      await this.cacheService.setHash(
        key,
        totals,
        SESSION_TOTALS_CACHE_TTL_SECONDS,
      );
      return totals;
    }
    const cash = Number(cached.cash) || 0;
    const qris = Number(cached.qris) || 0;
    return { cash, qris, grandTotal: cash + qris };
  }

  async incrementSessionTotal(
    sessionId: string,
    paymentMethod: PaymentMethod,
    amount: number,
  ) {
    const key = this.sessionTotalsCacheKey(sessionId);
    const cached = await this.cacheService.getHash(key);
    if (!cached) {
      const totals = await this.calculateSessionTotals(sessionId);
      totals[paymentMethod] += amount;
      totals.grandTotal += amount;
      await this.cacheService.setHash(
        key,
        totals,
        SESSION_TOTALS_CACHE_TTL_SECONDS,
      );
      return;
    }
    await this.cacheService.incrementHash(
      key,
      paymentMethod,
      amount,
      SESSION_TOTALS_CACHE_TTL_SECONDS,
    );
    await this.cacheService.incrementHash(
      key,
      'grandTotal',
      amount,
      SESSION_TOTALS_CACHE_TTL_SECONDS,
    );
  }

  async invalidateSessionTotals(sessionId: string) {
    await this.cacheService.del(this.sessionTotalsCacheKey(sessionId));
  }

  async findOne(storeId: string, id: string) {
    const entity = await this.model.findOne({
      where: {
        id,
        storeId,
      },
      include: [GET_POSSESSION_ENTRY_ITEM_INCLUDE()],
    });
    if (!entity) throw new NotFoundException('Session not found');

    const totalObj = await this.getSessionTotals(entity.id);

    return {
      ...entity.get({ plain: true }),
      ...totalObj,
    };
  }

  async getSessionByStore(
    storeId: string,
    options?: TxOptions,
  ): Promise<PosSessionWithSummary | null> {
    const entity = await this.model.findOne({
      where: {
        status: PosSessionEntryStatus.ACTIVE,
        storeId,
      },
      include: [
        GET_POSSESSION_ENTRY_ITEM_INCLUDE(),
        {
          ...GET_USER_INCLUDE(),
          as: 'creator',
        },
      ],
      ...options,
    });

    if (!entity) return null;

    const totalObj = await this.getSessionTotals(entity.id);

    return {
      ...entity.get({ plain: true }),
      ...totalObj,
    };
  }

  /** Memvalidasi dan mencatat konsumsi stok session dengan row lock dalam transaksi. */
  async consumeSessionStock(
    sessionId: string,
    requirements: PosSessionStockRequirement[],
    options?: TxOptions,
  ) {
    const orderedRequirements = [...requirements].sort((a, b) =>
      a.itemId.localeCompare(b.itemId),
    );

    for (const requirement of orderedRequirements) {
      const sessionItem = await this.posSessionEntryItemModel.findOne({
        where: {
          posSessionId: sessionId,
          itemId: requirement.itemId,
        },
        ...options,
        lock: options?.transaction.LOCK.UPDATE,
      });

      if (!sessionItem) {
        throw new BadRequestException(
          `Item ${requirement.itemId} is not tracked by this POS session`,
        );
      }

      const availableQty = sessionItem.openingQty - sessionItem.soldQty;

      if (requirement.validateAvailable && requirement.qty > availableQty) {
        const itemData = await this.itemService.findOne(requirement.itemId);
        throw new ConflictException(
          `Insufficient POS session stock for item ${itemData.name}. Available: ${availableQty}, required: ${requirement.qty}`,
        );
      }

      await sessionItem.increment('soldQty', {
        by: requirement.qty,
        ...options,
      });
    }
  }

  /**
   * opening entry input validation
   * return openingstock items
   * */
  validateOpeningEntryItems(
    items: CreatePosSessionEntryItemDto[] = [],
    availableItems: Item[],
    allowNegativeStock: boolean,
  ): Map<string, number> {
    const requestedOpeningStocks = new Map<string, number>();
    const availableItemsById = new Map(
      availableItems.map((item) => [item.id, item]),
    );

    for (const entry of items) {
      const item = availableItemsById.get(entry.itemId);
      if (!item) {
        throw new BadRequestException(
          `Item '${entry.itemId}' is not available for POS session entry`,
        );
      }
      if (requestedOpeningStocks.has(entry.itemId)) {
        throw new BadRequestException(
          `Duplicate opening stock entry for item '${item.name}'`,
        );
      }
      if (!Number.isInteger(entry.openingQty) || entry.openingQty < 0) {
        throw new BadRequestException(
          `Opening stock must be a non-negative integer for item '${item.name}'`,
        );
      }

      if (!allowNegativeStock) {
        const binActualQty = item.bin?.actualQty ?? 0;
        if (binActualQty < 0) {
          throw new ConflictException(
            `Cannot open POS with negative stock for item '${item.name}'`,
          );
        }
        if (entry.openingQty > binActualQty) {
          throw new ConflictException(
            `Insufficient stock for item '${item.name}'`,
          );
        }
      }
      requestedOpeningStocks.set(entry.itemId, entry.openingQty);
    }

    return requestedOpeningStocks;
  }

  @HandleSequelizeErrors()
  async create(
    storeId: string,
    creator: string,
    openingCash: number | undefined,
    items: CreatePosSessionEntryItemDto[],
  ) {
    const storeSetting =
      await this.storeSettingService.getStoreSettings(storeId);

    const entity = await this.sequelize.transaction(async (t) => {
      const tx = { transaction: t };
      const activeSession = await this.getSessionByStore(storeId, tx);
      if (activeSession) {
        throw new ConflictException(
          'A POS session is already open for this store',
        );
      }

      if (storeSetting.requireOpeningCash && !openingCash) {
        throw new BadRequestException('Opening cash required');
      }

      const availableItems = await this.itemService.getPosSessionAvailableItem(
        storeId,
        tx,
      );

      if (!availableItems.length) {
        throw new NotFoundException(
          'You have to create an item to open pos session',
        );
      }

      const requestedOpeningStocks = this.validateOpeningEntryItems(
        items,
        availableItems,
        storeSetting.allowNegativeStock,
      );

      const itemEntity = await this.model.create(
        {
          storeId,
          createdBy: creator,
          openingCash,
        },
        tx,
      );

      const openingStocks = new Map<string, number>();
      for (const item of availableItems) {
        const binActualQty = item.bin?.actualQty ?? 0;
        const defaultOpeningQty =
          storeSetting.allowNegativeStock && binActualQty < 0
            ? 0
            : binActualQty;
        const openingQty = requestedOpeningStocks.has(item.id)
          ? requestedOpeningStocks.get(item.id)!
          : defaultOpeningQty;

        if (
          !storeSetting.allowNegativeStock &&
          (item.bin.actualQty < 0 ||
            openingQty > item.bin.actualQty)
        ) {
          throw new ConflictException(
            `Cannot open POS with insufficient or negative stock for item '${item.name}'`,
          );
        }
        await this.binService.updateReservedQty(
          item.id,
          openingQty,
          tx,
        );

        openingStocks.set(item.id, openingQty);
      }

      const itemRecords = await Promise.all(
        availableItems.map(async (item) => ({
          itemId: item.id,
          openingQty: openingStocks.get(item.id) ?? 0,
          soldQty: 0,
          posSessionId: itemEntity.id,
        })),
      );

      if (itemRecords?.length) {
        await this.posSessionEntryItemModel.bulkCreate(itemRecords, tx);
      }

      return itemEntity;
    });
    await this.cacheService.setHash(
      this.sessionTotalsCacheKey(entity.id),
      {
        cash: 0,
        qris: 0,
        grandTotal: 0,
      },
      SESSION_TOTALS_CACHE_TTL_SECONDS,
    );
    return entity;
  }

  findAndCountAll(query: QueryPosSessionEntryDto, pagination?: PaginationDto) {
    return this.model.findAndCountAll({
      distinct: true,
      where: { ...query },
      order: [['createdAt', 'DESC']],
      include: [
        GET_STORE_INCLUDE(),
        GET_POSSESSION_ENTRY_ITEM_INCLUDE(),
        {
          ...GET_USER_INCLUDE(),
          as: 'creator',
        },
        {
          ...GET_USER_INCLUDE(),
          as: 'closer',
        },
      ],
      ...(pagination?.getPagination() ?? {}),
    });
  }

  async closePos(
    storeId: string,
    closedBy: string,
    dto: ClosePosSessionEntryDto,
  ) {
    const storeSetting = await this.storeSettingService.getStoreSettings(storeId);

    const sessionId = await this.sequelize.transaction(async (t) => {
      const tx = { transaction: t };

      const sessionData = await this.getSessionByStore(storeId, tx);

      if (!sessionData)
        throw new NotFoundException(`Session not found for storeId ${storeId}`);

      const { grandTotal, cash, qris, ...currentSession } = sessionData;

      if (currentSession.status !== PosSessionEntryStatus.ACTIVE) {
        throw new ConflictException('POS session is already closed');
      }

      const closingItems = new Map<string, number>();
      if (storeSetting.requireClosingStockCount) {
        if (dto.items === undefined) {
          throw new BadRequestException(
            'Closing items are required when closing stock count is enabled',
          );
        }
        if (dto.actualCash === undefined) {
          throw new BadRequestException(
            'Actual cash is required when closing stock count is enabled',
          );
        }

        dto.items.forEach((item) =>
          closingItems.set(item.itemId, item.actualQty),
        );
        const sessionItemIds = new Set(
          currentSession.items.map((item) => item.itemId),
        );
        if (
          closingItems.size !== sessionItemIds.size ||
          [...closingItems.keys()].some((itemId) => !sessionItemIds.has(itemId))
        ) {
          throw new BadRequestException(
            'Closing items must match all items tracked by the POS session',
          );
        }

        const expectedCash = currentSession.openingCash + cash;
        const cashDiff = dto.actualCash - expectedCash;
        const stockVariances = currentSession.items.filter((item) => {
          const actualQty = closingItems.get(item.itemId)!;

          return actualQty !== item.openingQty - item.soldQty;
        });

        if (
          (cashDiff !== 0 || stockVariances.length > 0) &&
          !dto.remarks?.trim()
        ) {
          throw new BadRequestException(
            'Remarks are required when there is a cash or stock variance',
          );
        }

        await Promise.all(
          currentSession.items.map(async (item) => {
            await this.posSessionEntryItemModel.update(
              {
                closingQty: item.openingQty - item.soldQty,
                actualQty: closingItems.get(item.itemId)!,
              },
              { where: { id: item.id }, ...tx },
            );
          }),
        );
      }

      await Promise.all(
        currentSession.items.map(async (m) => {
          if (m.soldQty === 0) return;
          await this.stockLedgerEntryService.create(
            {
              createDto: {
                itemId: m.itemId,
                qty: m.soldQty,
                ledgerDirection: LedgerDirection.OUT,
                storeId,
                reference: LedgerReference.POS_SESSION,
                referenceId: currentSession.id,
              },
            },
            tx,
          );
        }),
      );

      await this.model.update(
        {
          actualCash: storeSetting.requireClosingStockCount
            ? dto.actualCash
            : null,
          remarks: dto.remarks ?? null,
          closedBy: closedBy,
          totalAmount: grandTotal,
          status: PosSessionEntryStatus.CLOSED,
          closedAt: new Date().toISOString(),
        },
        { where: { id: currentSession.id }, ...tx },
      );

      return currentSession.id;
    });
    await this.invalidateSessionTotals(sessionId);
  }
}
