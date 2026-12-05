import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TransactionsModule } from '../transactions/transactions.module';
import { SubscriptionCharge } from './entities/subscription-charge.entity';
import { SubscriptionPause } from './entities/subscription-pause.entity';
import { Subscription } from './entities/subscription.entity';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

@Module({
  // TransactionsModule supplies the shared expense writer.
  imports: [
    TypeOrmModule.forFeature([
      Subscription,
      SubscriptionCharge,
      SubscriptionPause,
    ]),
    TransactionsModule,
  ],
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService],
})
export class SubscriptionsModule {}
