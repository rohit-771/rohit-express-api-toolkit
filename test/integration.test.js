'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../example/app');

describe('example Express application integration', () => {
  const app = createApp({
    enableLogging: false,
    rateLimit: { windowMs: 1000, max: 20 },
  });

  after(() => {
    if (app.locals.apiLimiter) {
      app.locals.apiLimiter.destroy();
    }
  });

  it('serves GET /health with standardized success response', async () => {
    const res = await request(app).get('/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.status, 'ok');
  });

  it('validates query params and returns paginated users on GET /api/users', async () => {
    const okRes = await request(app).get('/api/users?page=1&limit=1');
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.data.length, 1);
    assert.deepEqual(okRes.body.meta, { page: 1, limit: 1, total: 2 });

    const badRes = await request(app).get('/api/users?page=0');
    assert.equal(badRes.status, 400);
    assert.equal(badRes.body.error.code, 'VALIDATION_ERROR');
  });

  it('creates a user on POST /api/users and rejects duplicates with 409', async () => {
    const createRes = await request(app)
      .post('/api/users')
      .send({ name: 'Carol Davis', email: 'carol@example.com' });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.name, 'Carol Davis');

    const dupRes = await request(app)
      .post('/api/users')
      .send({ name: 'Carol Clone', email: 'carol@example.com' });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_EMAIL');
  });

  it('handles found resource (200), missing resource (404), invalid params (400), unknown routes (404), and server errors (500)', async () => {
    const foundUser = await request(app).get('/api/users/1');
    assert.equal(foundUser.status, 200);
    assert.equal(foundUser.body.data.id, 1);

    const missingUser = await request(app).get('/api/users/999');
    assert.equal(missingUser.status, 404);
    assert.equal(missingUser.body.error.code, 'USER_NOT_FOUND');

    const invalidParam = await request(app).get('/api/users/not-a-number');
    assert.equal(invalidParam.status, 400);

    const notFound = await request(app).get('/no-such-route');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.body.error.code, 'NOT_FOUND');

    const serverErr = await request(app).get('/api/error-demo');
    assert.equal(serverErr.status, 500);
    assert.equal(serverErr.body.success, false);
  });
});
