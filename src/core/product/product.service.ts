import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

@Injectable()
export class ProductService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateProductDto) {
    const existing = await this.prisma.product.findUnique({
      where: { sku: dto.sku },
    });
    if (existing) {
      throw new ConflictException(`Product with SKU ${dto.sku} already exists`);
    }

    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sku: dto.sku,
          name: dto.name,
          barcode: dto.barcode,
          category: dto.category,
        },
      });

      await tx.stock.create({
        data: {
          sku: dto.sku,
          total: 0,
          reserved: 0,
          buffer: 0,
          available: 0,
        },
      });

      return product;
    });
  }

  async findAll(filters?: { category?: string; search?: string }) {
    return this.prisma.product.findMany({
      where: {
        ...(filters?.category && { category: filters.category }),
        ...(filters?.search && {
          OR: [
            { sku: { contains: filters.search, mode: 'insensitive' } },
            { name: { contains: filters.search, mode: 'insensitive' } },
            { barcode: { contains: filters.search, mode: 'insensitive' } },
          ],
        }),
      },
      include: { stock: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(sku: string) {
    const product = await this.prisma.product.findUnique({
      where: { sku },
      include: {
        stock: true,
        batches: { orderBy: { arrivedAt: 'desc' } },
        sales: { orderBy: { soldAt: 'desc' }, take: 10 },
      },
    });
    if (!product) throw new NotFoundException(`Product ${sku} not found`);
    return product;
  }

  async update(sku: string, dto: UpdateProductDto) {
    await this.findOne(sku);
    return this.prisma.product.update({
      where: { sku },
      data: dto,
    });
  }

  async remove(sku: string) {
    const product = await this.findOne(sku);

    if (product.stock && product.stock.total > 0) {
      throw new ConflictException(
        'Cannot delete product with remaining stock. Remove all batches first.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.stock.deleteMany({ where: { sku } });
      await tx.event.deleteMany({ where: { sku } });
      return tx.product.delete({ where: { sku } });
    });
  }
}
