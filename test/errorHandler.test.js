'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { AppError, errorHandler } = require('../src');

describe('AppError and errorHandler()', () => {
  describe('AppError', () => {
    it('creates an operational error with custom statusCode, code, and details', () => {
      const err = new AppError('Conflict occurred', 409, {
        code: 'CONFLICT',
        details: { field: 'email' },
      });

      assert.ok(err instanceof Error);
      assert.equal(err.name, 'AppError');
      assert.equal(err.message, 'Conflict occurred');
      assert.equal(err.statusCode, 409);
      assert.equal(err.code, 'CONFLICT');
      assert.deepEqual(err.details, { field: 'email' });
      assert.equal(err.isOperational, true);
    });

    it('validates constructor arguments', () => {
      assert.throws(() => new AppError('', 400), TypeError);
      assert.throws(() => new AppError('Bad', 200), RangeError);
      assert.throws(() => new AppError('Bad', 600), RangeError);
      assert.throws(() => new AppError('Bad', 400, null), TypeError);
      assert.throws(() => new AppError('Bad', 400, []), TypeError);
    });
  });

  describe('errorHandler()', () => {
    it('handles custom statusCode and status properties', async () => {
      const app = express();
      app.get('/app-err', (req, res, next) => {
        next(new AppError('Forbidden resource', 403, { code: 'FORBIDDEN' }));
      });
      app.get('/plain-status', (req, res, next) => {
        const err = new Error('Too large');
        err.status = 413;
        next(err);
      });
      app.use(errorHandler({ includeStack: false }));

      const r1 = await request(app).get('/app-err');
      assert.equal(r1.status, 403);
      assert.deepEqual(r1.body, {
        success: false,
        message: 'Forbidden resource',
        error: { code: 'FORBIDDEN' },
      });

      const r2 = await request(app).get('/plain-status');
      assert.equal(r2.status, 413);
      assert.equal(r2.body.message, 'Too large');
    });

    it('hides stack traces and masks non-operational 500 messages, codes, and details in production', async (t) => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      t.after(() => {
        process.env.NODE_ENV = originalEnv;
      });

      const app = express();
      app.get('/boom', () => {
        const err = new Error('Sensitive SQL connection string leaked');
        err.code = 'ECONNREFUSED';
        err.details = { host: '10.0.0.5' };
        throw err;
      });
      app.get('/operational-503', (req, res, next) => {
        next(new AppError('Upstream maintenance', 503, { code: 'MAINTENANCE' }));
      });
      app.use(errorHandler());

      const r1 = await request(app).get('/boom');
      assert.equal(r1.status, 500);
      assert.equal(r1.body.message, 'Internal Server Error');
      assert.equal(r1.body.error, undefined);

      const r2 = await request(app).get('/operational-503');
      assert.equal(r2.status, 503);
      assert.equal(r2.body.message, 'Upstream maintenance');
      assert.equal(r2.body.error.stack, undefined);
      assert.equal(r2.body.error.code, 'MAINTENANCE');
    });

    it('includes stack traces in non-production unless disabled', async (t) => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      t.after(() => {
        process.env.NODE_ENV = originalEnv;
      });

      const app = express();
      app.get('/dev-err', () => {
        throw new Error('Debug details');
      });
      app.use(errorHandler());

      const res = await request(app).get('/dev-err');
      assert.equal(res.status, 500);
      assert.equal(res.body.message, 'Debug details');
      assert.match(res.body.error.stack, /Debug details/);
    });

    it('returns 400 INVALID_JSON for malformed JSON payloads', async () => {
      const app = express();
      app.use(express.json());
      app.post('/json', (req, res) => res.json({ ok: true }));
      app.use(errorHandler({ includeStack: false }));

      const res = await request(app)
        .post('/json')
        .set('Content-Type', 'application/json')
        .send('{"broken":');

      assert.equal(res.status, 400);
      assert.equal(res.body.success, false);
      assert.equal(res.body.message, 'Invalid JSON payload');
      assert.equal(res.body.error.code, 'INVALID_JSON');
    });

    it('invokes onError safely even if onError itself throws', async () => {
      const captured = [];
      const app = express();
      app.get('/hook', () => {
        throw new AppError('Bad input', 400);
      });
      app.use(
        errorHandler({
          includeStack: false,
          onError(err, req) {
            captured.push({ msg: err.message, path: req.path });
            throw new Error('Logger failed');
          },
        })
      );

      const res = await request(app).get('/hook');
      assert.equal(res.status, 400);
      assert.equal(captured.length, 1);
      assert.deepEqual(captured[0], { msg: 'Bad input', path: '/hook' });
    });

    it('delegates to default Express handler when headersSent is true', () => {
      const middleware = errorHandler();
      let forwardedErr = null;
      const res = { headersSent: true };
      middleware(new Error('Late error'), {}, res, (err) => {
        forwardedErr = err;
      });
      assert.equal(forwardedErr.message, 'Late error');
    });

    it('handles non-Error values and empty Error messages safely', async () => {
      const app = express();
      app.get('/string-err', (req, res, next) => next('String failure'));
      app.get('/empty-err', (req, res, next) => next(new Error('')));
      app.get('/empty-400', (req, res, next) => {
        const err = new Error('');
        err.statusCode = 400;
        next(err);
      });
      app.use(errorHandler({ includeStack: false }));

      const r1 = await request(app).get('/string-err');
      assert.equal(r1.status, 500);
      assert.equal(r1.body.message, 'String failure');

      const r2 = await request(app).get('/empty-err');
      assert.equal(r2.status, 500);
      assert.equal(r2.body.message, 'Internal Server Error');

      const r3 = await request(app).get('/empty-400');
      assert.equal(r3.status, 400);
      assert.equal(r3.body.message, 'Request failed');
    });

    it('validates configuration options', () => {
      assert.throws(() => errorHandler(null), TypeError);
      assert.throws(() => errorHandler([]), TypeError);
      assert.throws(() => errorHandler({ includeStack: 'yes' }), TypeError);
      assert.throws(() => errorHandler({ defaultMessage: '' }), TypeError);
      assert.throws(() => errorHandler({ onError: 'not-a-fn' }), TypeError);
    });
  });
});
