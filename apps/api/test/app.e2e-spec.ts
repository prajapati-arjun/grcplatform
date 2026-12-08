import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Secureline GRC API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );

    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Health', () => {
    it('GET /api → redirects or returns 404 on unknown routes', async () => {
      const res = await request(app.getHttpServer()).get('/api/unknown-route');
      expect(res.status).toBeGreaterThanOrEqual(400);
    });
  });

  describe('Auth', () => {
    it('POST /api/v1/auth/login → 401 with invalid credentials', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'notexist@example.com', password: 'wrongpassword' });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('POST /api/v1/auth/login → 400 with invalid email format', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'not-an-email', password: 'password123' });

      expect(res.status).toBe(400);
    });

    it('GET /api/v1/auth/me → 401 without token', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/auth/me');
      expect(res.status).toBe(401);
    });
  });

  describe('Protected routes', () => {
    it('GET /api/v1/controls → 401 without auth', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/controls');
      expect(res.status).toBe(401);
    });

    it('GET /api/v1/risks → 401 without auth', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/risks');
      expect(res.status).toBe(401);
    });

    it('GET /api/v1/dashboard/executive → 401 without auth', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/dashboard/executive');
      expect(res.status).toBe(401);
    });
  });

  describe('Request validation', () => {
    it('POST /api/v1/auth/refresh → 400 with missing refreshToken', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({});

      expect(res.status).toBe(400);
    });
  });
});
