import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import { ProductService } from './product.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

@Controller('product')
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  @Post()
  create(@Body() dto: CreateProductDto) {
    return this.productService.create(dto);
  }

  @Get()
  findAll(
    @Query('category') category?: string,
    @Query('search') search?: string,
  ) {
    return this.productService.findAll({ category, search });
  }

  @Get(':sku')
  findOne(@Param('sku') sku: string) {
    return this.productService.findOne(sku);
  }

  @Patch(':sku')
  update(@Param('sku') sku: string, @Body() dto: UpdateProductDto) {
    return this.productService.update(sku, dto);
  }

  @Delete(':sku')
  remove(@Param('sku') sku: string) {
    return this.productService.remove(sku);
  }
}
