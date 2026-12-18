import { describe, expect, it, mock } from 'bun:test';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { PosSessionEntryService } from './pos-session-entry.service';
import { PosSessionEntryStatus } from '../utils/pos.type';

function createService(overrides?: {
  allowNegativeStock?: boolean;
  requireClosingStockCount?: boolean;
  requireOpeningCash?: boolean;
}) {
  const model = {
    create: mock(async (data: unknown) => ({
      id: 'session-1',
      ...(data as object),
    })),
    update: mock(async () => [1]),
  };
  const posSessionEntryItemModel = {
    findOne: mock(async () => undefined),
    bulkCreate: mock(async () => []),
    update: mock(async () => [1]),
  };
  const itemService = {
    findOne: mock(async (itemId: string) => ({
      id: itemId,
      name: `Item ${itemId}`,
    })),
    getPosSessionAvailableItem: mock(async () => []),
  };
  const binService = {
    updateReservedQty: mock(async () => [1]),
  };
  const sequelize = {
    transaction: mock(async (callback: (transaction: unknown) => unknown) =>
      callback({
        LOCK: { UPDATE: 'UPDATE' },
      }),
    ),
  };
  const stockLedgerEntryService = {
    create: mock(async () => undefined),
  };
  const cacheService = {
    setHash: mock(async () => undefined),
    del: mock(async () => undefined),
  };
  const salesInvoiceModel = {};
  const storeSettingService = {
    getStoreSettings: mock(async () => ({
      allowNegativeStock: overrides?.allowNegativeStock ?? false,
      requireClosingStockCount:
        overrides?.requireClosingStockCount ?? false,
      requireOpeningCash: overrides?.requireOpeningCash ?? false,
    })),
  };

  const service = new PosSessionEntryService(
    model as never,
    posSessionEntryItemModel as never,
    itemService as never,
    binService as never,
    sequelize as never,
    stockLedgerEntryService as never,
    cacheService as never,
    salesInvoiceModel as never,
    storeSettingService as never,
  );

  return {
    service,
    model,
    posSessionEntryItemModel,
    itemService,
    binService,
    stockLedgerEntryService,
  };
}

describe('PosSessionEntryService opening stock policy', () => {
  it('rejects opening quantity above bin stock when negative stock is disabled', async () => {
    const { service, itemService } = createService({
      allowNegativeStock: false,
    });
    itemService.findOne.mockImplementation(async (itemId: string) => ({
      id: itemId,
      name: `Item ${itemId}`,
    }));

    expect(() =>
      service.validateOpeningEntryItems(
        [{ itemId: 'item-1', openingQty: 6 }],
        [
          {
            id: 'item-1',
            name: 'Item item-1',
            bin: { actualQty: 5 },
          } as never,
        ],
        false,
      ),
    ).toThrow(ConflictException);
  });

  it('allows opening quantity above bin stock when negative stock is enabled', async () => {
    const { service } = createService({ allowNegativeStock: true });

    expect(
      service.validateOpeningEntryItems(
        [{ itemId: 'item-1', openingQty: 6 }],
        [
          {
            id: 'item-1',
            name: 'Item item-1',
            bin: { actualQty: 5 },
          } as never,
        ],
        true,
      ),
    ).toEqual(new Map([['item-1', 6]]));
  });

  it('uses zero instead of negative bin stock as the default opening quantity', async () => {
    const { service, itemService, binService } = createService({
      allowNegativeStock: true,
    });
    itemService.getPosSessionAvailableItem.mockImplementation(async () =>
      [
        {
          id: 'item-1',
          name: 'Item item-1',
          bin: { actualQty: -2 },
        },
      ] as never,
    );
    (service as never as { getSessionByStore: () => Promise<undefined> })
      .getSessionByStore = async () => undefined;

    await service.create('store-1', 'user-1', 0, []);

    expect(binService.updateReservedQty).toHaveBeenCalledWith(
      'item-1',
      0,
      expect.anything(),
    );
  });

  it('rejects opening from an already negative bin when negative stock is disabled', async () => {
    const { service, itemService } = createService({
      allowNegativeStock: false,
    });
    itemService.getPosSessionAvailableItem.mockImplementation(async () =>
      [
        {
          id: 'item-1',
          name: 'Item item-1',
          bin: { actualQty: -2 },
        },
      ] as never,
    );
    (service as never as { getSessionByStore: () => Promise<undefined> })
      .getSessionByStore = async () => undefined;

    await expect(
      service.create('store-1', 'user-1', 0, []),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('PosSessionEntryService stock consumption', () => {
  it('rejects insufficient stock by default', async () => {
    const { service, posSessionEntryItemModel, itemService } =
      createService();
    posSessionEntryItemModel.findOne.mockImplementation(async () =>
      ({
        openingQty: 2,
        soldQty: 0,
        increment: mock(async () => undefined),
      }) as never,
    );

    await expect(
      service.consumeSessionStock(
        'session-1',
        [{ itemId: 'item-1', qty: 3, validateAvailable: true }],
        {
          transaction: { LOCK: { UPDATE: 'UPDATE' } },
        } as never,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(itemService.findOne).toHaveBeenCalledWith('item-1');
  });

  it('allows stock to become negative when the requirement bypasses validation', async () => {
    const increment = mock(async () => undefined);
    const { service, posSessionEntryItemModel } = createService({
      allowNegativeStock: true,
    });
    posSessionEntryItemModel.findOne.mockImplementation(async () =>
      ({
        openingQty: 2,
        soldQty: 0,
        increment,
      }) as never,
    );

    await service.consumeSessionStock(
      'session-1',
      [{ itemId: 'item-1', qty: 3, validateAvailable: false }],
      {
        transaction: { LOCK: { UPDATE: 'UPDATE' } },
      } as never,
    );

    expect(increment).toHaveBeenCalled();
  });
});

describe('PosSessionEntryService closing policy', () => {
  it('requires closing items and actual cash when closing stock count is enabled', async () => {
    const { service } = createService({ requireClosingStockCount: true });
    (service as never as { getSessionByStore: () => Promise<unknown> })
      .getSessionByStore = async () => ({
      id: 'session-1',
      status: PosSessionEntryStatus.ACTIVE,
      openingCash: 100,
      items: [{ id: 'line-1', itemId: 'item-1', openingQty: 5, soldQty: 0 }],
      cash: 0,
      qris: 0,
      grandTotal: 0,
    });

    await expect(
      service.closePos('store-1', 'user-1', {
        remarks: '',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('closes without items or actual cash when closing stock count is disabled', async () => {
    const { service, model } = createService({
      requireClosingStockCount: false,
    });
    (service as never as { getSessionByStore: () => Promise<unknown> })
      .getSessionByStore = async () => ({
      id: 'session-1',
      status: PosSessionEntryStatus.ACTIVE,
      openingCash: 100,
      items: [{ id: 'line-1', itemId: 'item-1', openingQty: 5, soldQty: 0 }],
      cash: 0,
      qris: 0,
      grandTotal: 0,
    });

    await service.closePos('store-1', 'user-1', {} as never);

    expect(model.update).toHaveBeenCalledWith(
      expect.objectContaining({
        actualCash: null,
        status: PosSessionEntryStatus.CLOSED,
      }),
      expect.anything(),
    );
  });
});
