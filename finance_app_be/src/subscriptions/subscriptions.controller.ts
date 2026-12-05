import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ActiveUser } from '../auth/decorators/active-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';
import { ConfirmSubscriptionChargeDto } from './dto/confirm-subscription-charge.dto';
import { UpdateSubscriptionDto } from './dto/update-subscription.dto';
import { SubscriptionsService } from './subscriptions.service';

/** Uses the JWT identity for all subscription operations. */
@UseGuards(JwtAuthGuard)
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Post()
  create(
    @ActiveUser('userId') userId: string,
    @Body() dto: CreateSubscriptionDto,
  ) {
    return this.subscriptionsService.create(userId, dto);
  }

  @Get()
  findAll(@ActiveUser('userId') userId: string) {
    return this.subscriptionsService.findAll(userId);
  }

  @Post(':id/charges/confirm')
  @HttpCode(HttpStatus.OK)
  confirmCharge(
    @ActiveUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { scheduledDate, accountId }: ConfirmSubscriptionChargeDto,
  ) {
    return this.subscriptionsService.confirmCharge(
      userId,
      id,
      scheduledDate,
      accountId,
    );
  }

  @Patch(':id')
  update(
    @ActiveUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSubscriptionDto,
  ) {
    return this.subscriptionsService.update(userId, id, dto);
  }

  @Patch(':id/deactivate')
  deactivate(
    @ActiveUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.subscriptionsService.deactivate(userId, id);
  }

  @Patch(':id/activate')
  activate(
    @ActiveUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.subscriptionsService.activate(userId, id);
  }
}
