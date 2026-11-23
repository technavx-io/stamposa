import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, Roles } from '../auth/decorators/auth.decorators';
import { AuthActor } from '../auth/auth.types';
import { requireBusiness } from '../businesses/business.util';
import { forbidden } from '../common/exceptions';
import { Idempotent } from '../common/idempotency/idempotent.decorator';
import { AnswerQuestionDto, SettleBillDto, UpdateOrderStatusDto } from './dto/ordering.dto';
import {
  BillView,
  BoardActor,
  BoardView,
  OrderingService,
  OrderView,
  QuestionView,
} from './ordering.service';

/**
 * The live counter board: incoming orders, open bills and guest questions.
 * Staff work it from the counter; the owner can open the same board.
 */
@ApiTags('Table ordering (counter)')
@ApiBearerAuth()
@Roles('STAFF', 'MERCHANT')
@Controller('ordering')
export class OrderingBoardController {
  constructor(private readonly ordering: OrderingService) {}

  @Get('board')
  @ApiOperation({ summary: 'Active orders, open bills and questions waiting for staff' })
  board(@CurrentActor() actor: AuthActor): Promise<BoardView> {
    return this.ordering.board(boardActor(actor));
  }

  @Post('orders/:id/status')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept, prepare, mark ready, serve or cancel an order' })
  updateStatus(
    @CurrentActor() actor: AuthActor,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ): Promise<OrderView> {
    return this.ordering.updateOrderStatus(boardActor(actor), id, dto.status, dto.reason);
  }

  @Post('bills/:id/settle')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a table bill paid and free the table' })
  settle(
    @CurrentActor() actor: AuthActor,
    @Param('id') id: string,
    @Body() dto: SettleBillDto,
  ): Promise<BillView> {
    return this.ordering.settleBill(boardActor(actor), id, dto.paymentMethod);
  }

  @Post('questions/:id/answer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Reply to a guest's question" })
  answer(
    @CurrentActor() actor: AuthActor,
    @Param('id') id: string,
    @Body() dto: AnswerQuestionDto,
  ): Promise<QuestionView> {
    return this.ordering.answerQuestion(boardActor(actor), id, dto.answer);
  }
}

function boardActor(actor: AuthActor): BoardActor {
  if (actor.role === 'STAFF') {
    return {
      businessId: actor.staff.businessId,
      actorType: 'STAFF',
      actorId: actor.staff.id,
      name: actor.staff.name,
    };
  }
  if (actor.role === 'MERCHANT') {
    return {
      businessId: requireBusiness(actor.merchant.business).id,
      actorType: 'MERCHANT',
      actorId: actor.merchant.id,
      name: actor.merchant.name,
    };
  }
  throw forbidden('FORBIDDEN', 'Only staff and owners can use the order board.');
}
