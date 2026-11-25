import { Module } from '@nestjs/common';
import { QrModule } from '../qr/qr.module';
import { DishAssistantService } from './dish-assistant.service';
import { MerchantOrderingController } from './merchant-ordering.controller';
import { OrderingBoardController } from './ordering-board.controller';
import { OrderingService } from './ordering.service';
import { PublicOrderingController } from './public-ordering.controller';

@Module({
  imports: [QrModule],
  controllers: [MerchantOrderingController, OrderingBoardController, PublicOrderingController],
  providers: [OrderingService, DishAssistantService],
})
export class OrderingModule {}
