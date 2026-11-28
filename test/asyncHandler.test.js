'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { asyncHandler, successResponse, errorHandler, AppError } = require('../src');

describe('asyncHandler()', () => {
  it('handles resolved async route handlers normally', async () => {
    const app = express();
    app.get(
      '/ok',
      asyncHandler(async (req, res) => {
        await Promise.resolve();
        return successResponse(res, { data: { ok: true } });
      })
    );

    const res = await request(app).get('/ok');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.deepEqual(res.body.data, { ok: true });
  });

  it('forwards rejected async errors to Express error middleware', async () => {
    const app = express();
    app.get(
      '/async-fail',
      asyncHandler(async () => {
        await Promise.resolve();
        throw new AppError('Async failure', 503, { code: 'SERVICE_UNAVAILABLE' });
      })
    );
    app.use(errorHandler({ includeStack: false }));

    const res = await request(app).get('/async-fail');
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, {
      success: false,
      message: 'Async failure',
      error: { code: 'SERVICE_UNAVAILABLE' },
    });
  });

  it('forwards synchronous throws inside the wrapped handler to next(err)', async () => {
    const app = express();
    app.get(
      '/sync-fail',
      asyncHandler(() => {
        throw new AppError('Sync failure', 400);
      })
    );
    app.use(errorHandler({ includeStack: false }));

    const res = await request(app).get('/sync-fail');
    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(res.body.message, 'Sync failure');
  });

  it('throws TypeError when given a non-function argument', () => {
    assert.throws(() => asyncHandler(null), TypeError);
    assert.throws(() => asyncHandler('handler'), TypeError);
    assert.throws(() => asyncHandler({}), TypeError);
  });
});
