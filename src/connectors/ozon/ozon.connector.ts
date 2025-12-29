import { MarketplaceConnector, PushStockItem } from '../connector.types';

export class OzonConnector implements MarketplaceConnector {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  fetchNewEvents(_since: Date): Promise<[]> {
    // TODO: implement Ozon API integration
    return Promise.resolve([]);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  pushStocks(_items: PushStockItem[]): Promise<void> {
    // TODO: implement Ozon API integration
    return Promise.resolve();
  }
}
