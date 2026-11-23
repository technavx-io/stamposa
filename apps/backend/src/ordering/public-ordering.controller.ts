import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/auth.decorators';
import { Idempotent } from '../common/idempotency/idempotent.decorator';
import { AskQuestionDto, PlaceOrderDto } from './dto/ordering.dto';
import {
  GuestStatusView,
  GuestTableView,
  OrderingService,
  OrderView,
  QuestionView,
} from './ordering.service';

/*
 * Guests on a restaurant's Wi-Fi share one IP, so the polled reads get a
 * generous limit while writes stay tight. Limits are per route.
 */
const READ_THROTTLE = { default: { limit: 1000, ttl: 60_000 } };
const ORDER_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
const QUESTION_THROTTLE = { default: { limit: 20, ttl: 60_000 } };

/**
 * Guest side of table ordering. No sign-in: the unguessable token in the
 * table QR is the credential, and staff accept every order before it is
 * prepared, so a stray link can't do real harm.
 */
@ApiTags('Table ordering (guest)')
@Public()
@Controller('public/tables/:token')
export class PublicOrderingController {
  constructor(private readonly ordering: OrderingService) {}

  @Get()
  @Throttle(READ_THROTTLE)
  @ApiOperation({ summary: 'Business, table and menu for the guest ordering page' })
  table(@Param('token') token: string): Promise<GuestTableView> {
    return this.ordering.guestTable(token);
  }

  @Get('status')
  @Throttle(READ_THROTTLE)
  @ApiOperation({ summary: "The table's running bill, order progress and answers (polled)" })
  status(@Param('token') token: string): Promise<GuestStatusView> {
    return this.ordering.guestStatus(token);
  }

  @Post('orders')
  @Idempotent()
  @Throttle(ORDER_THROTTLE)
  @ApiOperation({ summary: 'Send an order to the counter' })
  placeOrder(@Param('token') token: string, @Body() dto: PlaceOrderDto): Promise<OrderView> {
    return this.ordering.placeOrder(token, dto);
  }

  @Post('bill-request')
  @HttpCode(HttpStatus.OK)
  @Throttle(ORDER_THROTTLE)
  @ApiOperation({ summary: 'Ask staff to bring the bill' })
  requestBill(@Param('token') token: string): Promise<GuestStatusView> {
    return this.ordering.requestBill(token);
  }

  @Post('questions')
  @Throttle(QUESTION_THROTTLE)
  @ApiOperation({ summary: 'Ask about a dish — the assistant or staff answers' })
  ask(@Param('token') token: string, @Body() dto: AskQuestionDto): Promise<QuestionView> {
    return this.ordering.askQuestion(token, dto);
  }

  @Post('questions/:id/escalate')
  @HttpCode(HttpStatus.OK)
  @Throttle(QUESTION_THROTTLE)
  @ApiOperation({ summary: 'Hand an assistant-answered question to staff' })
  escalate(@Param('token') token: string, @Param('id') id: string): Promise<QuestionView> {
    return this.ordering.escalateQuestion(token, id);
  }
}
