/**
 * Basic health check test
 * Tests the /api/health endpoint
 */

import request from 'supertest';
import { jest, describe, beforeAll, test, expect } from '@jest/globals';
import { createServer } from '../src/server.js';

describe('Health Check API', () => {
  let app;

  beforeAll(() => {
    // Create a mock bot for testing
    const mockBot = {
      launch: jest.fn(),
      stop: jest.fn()
    };
    app = createServer(mockBot);
  });

  test('GET /api/health should return health status', async () => {
    const response = await request(app).get('/api/health');
    
    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('status');
    expect(response.body).toHaveProperty('service', 'moki-bot');
    expect(response.body).toHaveProperty('timestamp');
    expect(response.body).toHaveProperty('uptime');
    expect(response.body).toHaveProperty('checks');
  });

  test('GET /api/health should include database check', async () => {
    const response = await request(app).get('/api/health');
    
    expect(response.body.checks).toHaveProperty('database');
    expect(['healthy', 'unhealthy', 'unknown']).toContain(response.body.checks.database);
  });

  test('GET /api/health should include redis check', async () => {
    const response = await request(app).get('/api/health');
    
    expect(response.body.checks).toHaveProperty('redis');
    expect(['healthy', 'unhealthy', 'not_configured', 'unknown']).toContain(response.body.checks.redis);
  });
});
