export type PushStockItem = { offerId: string; available: number };

export interface MarketplaceConnector {
  fetchNewEvents(since: Date): Promise<
    Array<{
      eventId: string;
      type: 'SALE' | 'CANCEL' | 'RETURN';
      sku: string;
      qty: number;
      createdAt: Date;
    }>
  >;
  pushStocks(items: PushStockItem[]): Promise<void>;
}

export class ConnectorRegistry {
  private map = new Map<'WB' | 'OZON' | 'YM', MarketplaceConnector>();
  set(mp: 'WB' | 'OZON' | 'YM', c: MarketplaceConnector) {
    this.map.set(mp, c);
  }
  get(mp: 'WB' | 'OZON' | 'YM') {
    const c = this.map.get(mp);
    if (!c) throw new Error(`No connector for ${mp}`);
    return c;
  }
}
