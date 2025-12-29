import { MarketplaceConnector, PushStockItem } from '../connector.types';

export class YmarketConnector implements MarketplaceConnector {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  fetchNewEvents(_since: Date): Promise<[]> {
    // TODO: implement Yandex Market API integration
    return Promise.resolve([]);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  pushStocks(_items: PushStockItem[]): Promise<void> {
    // TODO: implement Yandex Market API integration
    return Promise.resolve();
  }
}
