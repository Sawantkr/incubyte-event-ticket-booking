import request from 'supertest';
import { app } from '../src/app';

describe('API health check', () => {
  it('returns a successful health response without requiring a database query', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});
