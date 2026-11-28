'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { rateLimiter } = require('../src');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('rateLimiter()', () => {
  it('allows requests up to max, sets headers, and returns 429 when exceeded', async (t) => {
    const limiter = rateLimiter({ windowMs: 1000, max: 2 });
    t.after(() => limiter.destroy());

    const app = express();
    app.use(limiter);
    app.get('/data', (req, res) => res.json({ ok: true }));

    const r1 = await request(app).get('/data');
    assert.equal(r1.status, 200);
    assert.equal(r1.headers['x-ratelimit-limit'], '2');
    assert.equal(r1.headers['x-ratelimit-remaining'], '1');
    assert.ok(r1.headers['x-ratelimit-reset']);

    const r2 = await request(app).get('/data');
    assert.equal(r2.status, 200);
    assert.equal(r2.headers['x-ratelimit-remaining'], '0');

    const r3 = await request(app).get('/data');
    assert.equal(r3.status, 429);
    assert.equal(r3.headers['x-ratelimit-remaining'], '0');
    assert.ok(Number(r3.headers['retry-after']) >= 1);
    assert.equal(r3.body.success, false);
    assert.equal(r3.body.error.code, 'RATE_LIMIT_EXCEEDED');
    assert.equal(r3.body.error.details.limit, 2);
  });

  it('resets request count after windowMs expires', async (t) => {
    const limiter = rateLimiter({ windowMs: 60, max: 1 });
    t.after(() => limiter.destroy());

    const app = express();
    app.use(limiter);
    app.get('/ping', (req, res) => res.json({ ok: true }));

    const r1 = await request(app).get('/ping');
    assert.equal(r1.status, 200);

    const r2 = await request(app).get('/ping');
    assert.equal(r2.status, 429);

    await sleep(80);

    const r3 = await request(app).get('/ping');
    assert.equal(r3.status, 200);
  });

  it('isolates limits per keyGenerator and supports skip, resetKey, resetAll, and custom handler', async (t) => {
    const limiter = rateLimiter({
      windowMs: 1000,
      max: 1,
      keyGenerator: (req) => req.headers['x-api-key'],
      skip: (req) => req.path === '/exempt',
      standardHeaders: false,
      handler: (req, res, next, info) => {
        return res.status(429).json({ custom: true, key: info.key, limit: info.limit });
      },
    });
    t.after(() => limiter.destroy());

    const app = express();
    app.use(limiter);
    app.get('/exempt', (req, res) => res.json({ ok: true }));
    app.get('/limited', (req, res) => res.json({ ok: true }));

    // Skipped route never increments or blocks.
    assert.equal((await request(app).get('/exempt').set('x-api-key', 'k1')).status, 200);
    assert.equal((await request(app).get('/exempt').set('x-api-key', 'k1')).status, 200);

    // Key k1 hits limit, while k2 is unaffected.
    const r1 = await request(app).get('/limited').set('x-api-key', 'k1');
    assert.equal(r1.status, 200);
    assert.equal(r1.headers['x-ratelimit-limit'], undefined);

    const r2 = await request(app).get('/limited').set('x-api-key', 'k1');
    assert.equal(r2.status, 429);
    assert.deepEqual(r2.body, { custom: true, key: 'k1', limit: 1 });

    const r3 = await request(app).get('/limited').set('x-api-key', 'k2');
    assert.equal(r3.status, 200);

    // Missing key falls back to 'unknown'.
    assert.equal((await request(app).get('/limited')).status, 200);
    const rUnknown = await request(app).get('/limited');
    assert.equal(rUnknown.status, 429);
    assert.equal(rUnknown.body.key, 'unknown');

    // Manual reset helpers work.
    limiter.resetKey('k1');
    assert.equal((await request(app).get('/limited').set('x-api-key', 'k1')).status, 200);

    limiter.resetAll();
    assert.equal((await request(app).get('/limited').set('x-api-key', 'k1')).status, 200);
  });

  it('throws on invalid configuration options', () => {
    assert.throws(() => rateLimiter(null), TypeError);
    assert.throws(() => rateLimiter([]), TypeError);
    assert.throws(() => rateLimiter({ windowMs: 0 }), RangeError);
    assert.throws(() => rateLimiter({ windowMs: -10 }), RangeError);
    assert.throws(() => rateLimiter({ windowMs: 1.5 }), RangeError);
    assert.throws(() => rateLimiter({ max: 0 }), RangeError);
    assert.throws(() => rateLimiter({ max: -5 }), RangeError);
    assert.throws(() => rateLimiter({ message: '' }), TypeError);
    assert.throws(() => rateLimiter({ statusCode: 200 }), RangeError);
    assert.throws(() => rateLimiter({ keyGenerator: 'ip' }), TypeError);
    assert.throws(() => rateLimiter({ skip: true }), TypeError);
    assert.throws(() => rateLimiter({ standardHeaders: 'true' }), TypeError);
    assert.throws(() => rateLimiter({ handler: {} }), TypeError);
  });
});
