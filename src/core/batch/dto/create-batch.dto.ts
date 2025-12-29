export class CreateBatchDto {
  sku!: string;
  quantity!: number;
  costPrice!: number;
  arrivedAt?: Date;
  note?: string;
}
