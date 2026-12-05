import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';

describe('TransactionsController', () => {
  let controller: TransactionsController;
  const findAll = jest.fn();

  beforeEach(async () => {
    // Test controller construction in isolation from the database.
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TransactionsController],
      providers: [{ provide: TransactionsService, useValue: { findAll } }],
    }).compile();

    controller = module.get<TransactionsController>(TransactionsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('lists transactions for the authenticated user', async () => {
    findAll.mockResolvedValue([]);

    await expect(controller.findAll('authenticated-user')).resolves.toEqual([]);
    expect(findAll).toHaveBeenCalledWith('authenticated-user');
  });

  describe('transaction HTTP routes', () => {
    let app: INestApplication<App>;
    const findOne = jest.fn();
    const reverse = jest.fn();
    const summarizeByCategory = jest.fn();

    beforeEach(async () => {
      findOne.mockReset();
      reverse.mockReset();
      summarizeByCategory.mockReset();
      const module = await Test.createTestingModule({
        controllers: [TransactionsController],
        providers: [
          {
            provide: TransactionsService,
            useValue: { findOne, reverse, summarizeByCategory },
          },
        ],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue({
          canActivate(context: ExecutionContext) {
            const request = context
              .switchToHttp()
              .getRequest<{ user: { userId: string } }>();
            request.user = { userId: 'authenticated-user' };
            return true;
          },
        })
        .compile();
      app = module.createNestApplication();
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it.each(['day', 'week', 'month', 'year'])(
      'forwards a %s summary for the authenticated user',
      async (groupBy) => {
        summarizeByCategory.mockResolvedValue([]);
        const query = { groupBy, from: '2026-12-01', to: '2026-12-04' };

        await request(app.getHttpServer())
          .get('/transactions/summary/by-category')
          .query(query)
          .expect(200, []);
        expect(summarizeByCategory).toHaveBeenCalledWith(
          'authenticated-user',
          expect.objectContaining(query),
        );
        expect(findOne).not.toHaveBeenCalled();
      },
    );

    it.each([
      { groupBy: undefined },
      { from: undefined },
      { to: undefined },
      { groupBy: 'quarter' },
      { from: '2026-2-01' },
      { from: '2026-02-29' },
      { from: '2026-12-01\n' },
      { to: '2026-12-04T00:00:00Z' },
    ])('rejects invalid summary parameters %j', async (invalid) => {
      await request(app.getHttpServer())
        .get('/transactions/summary/by-category')
        .query({
          groupBy: 'day',
          from: '2026-12-01',
          to: '2026-12-04',
          ...invalid,
        })
        .expect(400);
      expect(summarizeByCategory).not.toHaveBeenCalled();
    });

    it('forwards the UUID and authenticated user ID', async () => {
      const id = '11111111-1111-4111-8111-111111111111';
      findOne.mockResolvedValue({ id });

      await request(app.getHttpServer())
        .get(`/transactions/${id}?userId=another-user`)
        .expect(200, { id });
      expect(findOne).toHaveBeenCalledWith(id, 'authenticated-user');
    });

    it('rejects a malformed UUID before calling the service', async () => {
      await request(app.getHttpServer()).get('/transactions/123').expect(400);
      expect(findOne).not.toHaveBeenCalled();
    });

    it('returns 200 and reverses the UUID for the authenticated user', async () => {
      const id = '11111111-1111-4111-8111-111111111111';
      const movement = {
        id,
        status: 'reversed',
        reversedAt: '2026-08-31T12:00:00.000Z',
      };
      reverse.mockResolvedValue(movement);

      await request(app.getHttpServer())
        .post(`/transactions/${id}/reverse`)
        .send({ userId: 'another-user' })
        .expect(200, movement);
      expect(reverse).toHaveBeenCalledWith(id, 'authenticated-user');
    });

    it('rejects an invalid reversal ID and leaves the DELETE route unavailable', async () => {
      await request(app.getHttpServer())
        .post('/transactions/123/reverse')
        .expect(400);
      await request(app.getHttpServer())
        .delete('/transactions/123')
        .expect(404);
      expect(reverse).not.toHaveBeenCalled();
    });
  });
});
