import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  ParseUUIDPipe,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { ActiveUser } from '../auth/decorators/active-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { CategorySummaryQueryDto } from './dto/category-summary-query.dto';

/** Uses the authenticated identity as the owner of each new movement. */
@UseGuards(JwtAuthGuard)
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Post()
  create(
    @ActiveUser('userId') userId: string,
    @Body() createTransactionDto: CreateTransactionDto,
  ) {
    return this.transactionsService.create(userId, createTransactionDto);
  }

  @Post('transfer')
  createTransfer(
    @ActiveUser('userId') userId: string,
    @Body() dto: CreateTransferDto,
  ) {
    return this.transactionsService.createTransfer(userId, dto);
  }

  @Get()
  findAll(@ActiveUser('userId') userId: string) {
    return this.transactionsService.findAll(userId);
  }

  @Get('summary/by-category')
  summarizeByCategory(
    @ActiveUser('userId') userId: string,
    @Query() query: CategorySummaryQueryDto,
  ) {
    return this.transactionsService.summarizeByCategory(userId, query);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @ActiveUser('userId') userId: string,
  ) {
    return this.transactionsService.findOne(id, userId);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateTransactionDto: UpdateTransactionDto,
  ) {
    return this.transactionsService.update(+id, updateTransactionDto);
  }

  @Post(':id/reverse')
  @HttpCode(HttpStatus.OK)
  reverse(
    @Param('id', ParseUUIDPipe) id: string,
    @ActiveUser('userId') userId: string,
  ) {
    return this.transactionsService.reverse(id, userId);
  }
}
