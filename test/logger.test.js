'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { requestLogger } = require('../src');

describe('requestLogger()', () => {
  it('logs method, url, status code, and duration in text format', async () => {
    const logs = [];
    const app = express();
    app.use(requestLogger({ logger: (entry) => logs.push(entry) }));
    app.get('/hello', (req, res) => res.status(201).json({ ok: true }));

    await request(app).get('/hello?x=1');
    assert.equal(logs.length, 1);
    assert.match(logs[0], /^GET \/hello\?x=1 201 - \d+\.\d{2} ms$/);
  });

  it('logs structured JSON when format is json', async () => {
    const logs = [];
    const app = express();
    app.use(requestLogger({ format: 'json', logger: (entry) => logs.push(entry) }));
    app.post('/items', (req, res) => res.status(400).json({ error: true }));

    await request(app).post('/items');
    assert.equal(logs.length, 1);
    const parsed = JSON.parse(logs[0]);
    assert.equal(parsed.method, 'POST');
    assert.equal(parsed.url, '/items');
    assert.equal(parsed.statusCode, 400);
    assert.equal(typeof parsed.durationMs, 'number');
    assert.ok(parsed.durationMs >= 0);
    assert.ok(!Number.isNaN(Date.parse(parsed.timestamp)));
  });

  it('supports custom formatter functions and skip predicate', async () => {
    const logs = [];
    const app = express();
    app.use(
      requestLogger({
        logger: (entry) => logs.push(entry),
        skip: (req) => req.path === '/health',
        format: (info) => `${info.statusCode}:${info.method}:${info.url}`,
      })
    );
    app.get('/health', (req, res) => res.sendStatus(200));
    app.get('/users', (req, res) => res.sendStatus(204));

    await request(app).get('/health');
    await request(app).get('/users');

    assert.deepEqual(logs, ['204:GET:/users']);
  });

  it('throws on invalid configuration options', () => {
    assert.throws(() => requestLogger(null), TypeError);
    assert.throws(() => requestLogger([]), TypeError);
    assert.throws(() => requestLogger({ logger: 'console' }), TypeError);
    assert.throws(() => requestLogger({ format: 'xml' }), TypeError);
    assert.throws(() => requestLogger({ skip: true }), TypeError);
  });
});
