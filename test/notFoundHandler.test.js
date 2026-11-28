'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { notFoundHandler, errorHandler } = require('../src');

describe('notFoundHandler()', () => {
  it('returns consistent 404 JSON response for unmatched routes', async () => {
    const app = express();
    app.get('/exists', (req, res) => res.json({ ok: true }));
    app.use(notFoundHandler());

    const res = await request(app).get('/missing/path?foo=bar');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, {
      success: false,
      message: 'Route GET /missing/path?foo=bar not found',
      error: {
        code: 'NOT_FOUND',
      },
    });
  });

  it('supports custom string and function messages', async () => {
    const app1 = express();
    app1.use(notFoundHandler({ message: 'Endpoint does not exist' }));
    const r1 = await request(app1).post('/nope');
    assert.equal(r1.status, 404);
    assert.equal(r1.body.message, 'Endpoint does not exist');

    const app2 = express();
    app2.use(notFoundHandler({ message: (req) => `Missing ${req.path}` }));
    const r2 = await request(app2).delete('/item/1');
    assert.equal(r2.status, 404);
    assert.equal(r2.body.message, 'Missing /item/1');
  });

  it('forwards AppError(404) to errorHandler when forwardToErrorHandler is true', async () => {
    let seenByErrorHandler = false;
    const app = express();
    app.use(notFoundHandler({ forwardToErrorHandler: true }));
    app.use(
      errorHandler({
        includeStack: false,
        onError(err) {
          seenByErrorHandler = err.statusCode === 404 && err.code === 'NOT_FOUND';
        },
      })
    );

    const res = await request(app).get('/unknown');
    assert.equal(res.status, 404);
    assert.equal(seenByErrorHandler, true);
  });

  it('throws on invalid configuration options', () => {
    assert.throws(() => notFoundHandler(null), TypeError);
    assert.throws(() => notFoundHandler([]), TypeError);
    assert.throws(() => notFoundHandler({ message: '' }), TypeError);
    assert.throws(() => notFoundHandler({ message: 42 }), TypeError);
    assert.throws(() => notFoundHandler({ forwardToErrorHandler: 'true' }), TypeError);
  });
});
