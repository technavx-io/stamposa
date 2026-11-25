import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Business, Merchant } from '@prisma/client';
import { CurrentMerchant, Roles } from '../auth/decorators/auth.decorators';
import { requireBusiness } from '../businesses/business.util';
import {
  CategoryDto,
  MenuItemDto,
  TableDto,
  UpdateCategoryDto,
  UpdateMenuItemDto,
  UpdateOrderingSettingsDto,
  UpdateTableDto,
} from './dto/ordering.dto';
import {
  MenuCategoryView,
  MenuItemView,
  MenuView,
  MerchantOrderingView,
  OrderingService,
  OrderingSettingsView,
  TableView,
} from './ordering.service';

type MerchantWithBusiness = Merchant & { business: Business | null };

/** The owner builds the menu, prints table QRs and switches ordering on. */
@ApiTags('Table ordering (owner)')
@ApiBearerAuth()
@Roles('MERCHANT')
@Controller('merchant/ordering')
export class MerchantOrderingController {
  constructor(private readonly ordering: OrderingService) {}

  @Get()
  @ApiOperation({ summary: 'Ordering settings, menu and tables' })
  overview(@CurrentMerchant() merchant: MerchantWithBusiness): Promise<MerchantOrderingView> {
    return this.ordering.merchantView(requireBusiness(merchant.business));
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Switch ordering on/off, set currency and tax' })
  updateSettings(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Body() dto: UpdateOrderingSettingsDto,
  ): Promise<OrderingSettingsView> {
    return this.ordering.updateSettings(requireBusiness(merchant.business), dto);
  }

  @Get('menu')
  @ApiOperation({ summary: 'Full menu, including sold-out dishes' })
  menu(@CurrentMerchant() merchant: MerchantWithBusiness): Promise<MenuView> {
    return this.ordering.menu(requireBusiness(merchant.business).id);
  }

  @Post('categories')
  @ApiOperation({ summary: 'Add a menu section' })
  createCategory(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Body() dto: CategoryDto,
  ): Promise<MenuCategoryView> {
    return this.ordering.createCategory(requireBusiness(merchant.business).id, dto);
  }

  @Patch('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Rename or reorder a menu section' })
  updateCategory(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
  ): Promise<void> {
    return this.ordering.updateCategory(requireBusiness(merchant.business).id, id, dto);
  }

  @Delete('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a section (its dishes become uncategorised)' })
  deleteCategory(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Param('id') id: string,
  ): Promise<void> {
    return this.ordering.deleteCategory(requireBusiness(merchant.business).id, id);
  }

  @Post('items')
  @ApiOperation({ summary: 'Add a dish' })
  createItem(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Body() dto: MenuItemDto,
  ): Promise<MenuItemView> {
    return this.ordering.createItem(requireBusiness(merchant.business).id, dto);
  }

  @Patch('items/:id')
  @ApiOperation({ summary: 'Edit a dish, mark it sold out or a chef’s pick' })
  updateItem(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Param('id') id: string,
    @Body() dto: UpdateMenuItemDto,
  ): Promise<MenuItemView> {
    return this.ordering.updateItem(requireBusiness(merchant.business).id, id, dto);
  }

  @Delete('items/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a dish (past bills keep it)' })
  deleteItem(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Param('id') id: string,
  ): Promise<void> {
    return this.ordering.deleteItem(requireBusiness(merchant.business).id, id);
  }

  @Get('tables')
  @ApiOperation({ summary: 'Tables with their order links' })
  tables(@CurrentMerchant() merchant: MerchantWithBusiness): Promise<TableView[]> {
    return this.ordering.listTables(requireBusiness(merchant.business).id);
  }

  @Post('tables')
  @ApiOperation({ summary: 'Add a table' })
  createTable(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Body() dto: TableDto,
  ): Promise<TableView> {
    return this.ordering.createTable(requireBusiness(merchant.business).id, dto.label);
  }

  @Patch('tables/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Rename a table or switch it off' })
  updateTable(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Param('id') id: string,
    @Body() dto: UpdateTableDto,
  ): Promise<void> {
    return this.ordering.updateTable(requireBusiness(merchant.business).id, id, dto);
  }

  @Post('tables/:id/rotate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Issue a new QR link (the old printed QR stops working)' })
  rotateTable(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Param('id') id: string,
  ): Promise<TableView> {
    return this.ordering.rotateTableToken(requireBusiness(merchant.business).id, id);
  }

  @Delete('tables/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a table that has never been billed' })
  deleteTable(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Param('id') id: string,
  ): Promise<void> {
    return this.ordering.deleteTable(requireBusiness(merchant.business).id, id);
  }

  @Get('tables/:id/qr')
  @ApiOperation({ summary: 'Table QR code (data URL) for on-screen preview' })
  tableQr(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Param('id') id: string,
    @Query('size') size?: string,
  ): Promise<{ label: string; orderUrl: string; qrDataUrl: string }> {
    return this.ordering.tableQr(requireBusiness(merchant.business).id, id, Number(size ?? 512));
  }

  @Get('tables/:id/qr.png')
  @Header('Content-Type', 'image/png')
  @ApiOperation({ summary: 'Printable table QR code PNG' })
  async tableQrPng(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Param('id') id: string,
    @Query('size') size?: string,
  ): Promise<StreamableFile> {
    const { label, png } = await this.ordering.tableQrPng(
      requireBusiness(merchant.business).id,
      id,
      Number(size ?? 1024),
    );
    const safe = label.replace(/[^a-zA-Z0-9_-]+/g, '-');
    return new StreamableFile(png, { disposition: `attachment; filename="table-${safe}-qr.png"` });
  }
}
