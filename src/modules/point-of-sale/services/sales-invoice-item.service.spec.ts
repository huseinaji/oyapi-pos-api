import { describe, expect, it, mock } from 'bun:test';
import { SalesInvoiceItemService } from './sales-invoice-item.service';
import {
  ItemStatus,
  ItemType,
} from '../../inventory/utils/types/item.type';

function createService(allowNegativeStock: boolean) {
  const model = {
    bulkCreate: mock(async (records: unknown) => records),
  };
  const itemService = {
    findOneForStore: mock(async () => ({
      id: 'item-1',
      name: 'Item 1',
      type: ItemType.FINISHED_GOOD,
      isMaintainStock: true,
      storeId: 'store-1',
      sellingPrice: 1000,
    })),
    findOne: mock(async () => undefined),
  };
  const posSessionService = {
    consumeSessionStock: mock(async () => undefined),
  };
  const storeSettingService = {
    getStoreSettings: mock(async () => ({ allowNegativeStock })),
  };

  const service = new SalesInvoiceItemService(
    model as never,
    itemService as never,
    posSessionService as never,
    storeSettingService as never,
  );

  return { service, posSessionService };
}

describe('SalesInvoiceItemService negative stock policy', () => {
  it('validates maintained-stock availability when negative stock is disabled', async () => {
    const { service, posSessionService } = createService(false);

    await service.generateFromSI(
      'invoice-1',
      'store-1',
      [{ itemId: 'item-1', qty: 3 }],
      'session-1',
      {} as never,
    );

    expect(posSessionService.consumeSessionStock).toHaveBeenCalledWith(
      'session-1',
      [
        {
          itemId: 'item-1',
          qty: 3,
          validateAvailable: true,
        },
      ],
      {},
    );
  });

  it('does not validate maintained-stock availability when negative stock is enabled', async () => {
    const { service, posSessionService } = createService(true);

    await service.generateFromSI(
      'invoice-1',
      'store-1',
      [{ itemId: 'item-1', qty: 3 }],
      'session-1',
      {} as never,
    );

    expect(posSessionService.consumeSessionStock).toHaveBeenCalledWith(
      'session-1',
      [
        {
          itemId: 'item-1',
          qty: 3,
          validateAvailable: false,
        },
      ],
      {},
    );
  });
});

describe('SalesInvoiceItemService bundle components', () => {
  it('expands a bundle into requirements for multiple components', async () => {
    const { service, posSessionService } = createService(false);
    const itemService = (service as never as {
      itemService: {
        findOneForStore: ReturnType<typeof mock>;
        findOne: ReturnType<typeof mock>;
      };
    }).itemService;

    itemService.findOneForStore.mockImplementation(async () =>
      ({
        id: 'bundle-1',
        name: 'Bundle 1',
        type: ItemType.ITEM_BUNDLE,
        storeId: 'store-1',
        sellingPrice: 5000,
        itemComponents: [
          { componentItemId: 'component-1', qty: 2 },
          { componentItemId: 'component-2', qty: 3 },
        ],
      }) as never,
    );
    itemService.findOne.mockImplementation(async (itemId: string) =>
      ({
        id: itemId,
        name: `Component ${itemId}`,
        type: ItemType.RAW_MATERIAL,
        isMaintainStock: true,
        storeId: 'store-1',
        status: ItemStatus.ACTIVE,
      }) as never,
    );

    await service.generateFromSI(
      'invoice-1',
      'store-1',
      [{ itemId: 'bundle-1', qty: 2 }],
      'session-1',
      {} as never,
    );

    expect(posSessionService.consumeSessionStock).toHaveBeenCalledWith(
      'session-1',
      [
        {
          itemId: 'component-1',
          qty: 4,
          validateAvailable: true,
        },
        {
          itemId: 'component-2',
          qty: 6,
          validateAvailable: true,
        },
      ],
      {},
    );
  });
});
