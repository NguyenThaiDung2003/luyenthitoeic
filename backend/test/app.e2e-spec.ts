import type { Server } from 'node:http';
import { KEEP_ALIVE_TIMEOUT_MS } from '../src/configure-app.js';
import { createTestApp, TestContext } from './helpers.js';

describe('Health (e2e)', () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestApp();
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('GET /api/health kết nối được CSDL thật', async () => {
    const response = await context.http().get('/api/health').expect(200);
    expect(response.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('giữ kết nối rảnh lâu hơn proxy phía trước để tránh ECONNRESET', () => {
    const server = context.app.getHttpServer() as Server;
    expect(server.keepAliveTimeout).toBe(KEEP_ALIVE_TIMEOUT_MS);
    expect(server.keepAliveTimeout).toBeGreaterThan(5_000);
    expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
  });
});
