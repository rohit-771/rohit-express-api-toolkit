'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { successResponse, errorResponse } = require('../src');

function createMockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('response utilities', () => {
  describe('successResponse()', () => {
    it('returns default 200 payload with success true and null data', () => {
      const res = createMockRes();
      successResponse(res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, {
        success: true,
        message: 'Success',
        data: null,
      });
    });

    it('supports custom statusCode, message, data, and meta', () => {
      const res = createMockRes();
      successResponse(res, {
        statusCode: 201,
        message: 'Created item',
        data: { id: 1 },
        meta: { total: 1 },
      });

      assert.equal(res.statusCode, 201);
      assert.deepEqual(res.body, {
        success: true,
        message: 'Created item',
        data: { id: 1 },
        meta: { total: 1 },
      });
    });

    it('preserves falsy data values such as 0, false, and empty string', () => {
      for (const value of [0, false, '']) {
        const res = createMockRes();
        successResponse(res, { data: value });
        assert.equal(res.body.data, value);
      }
    });

    it('works end-to-end in an Express route', async () => {
      const app = express();
      app.get('/items', (req, res) => {
        return successResponse(res, {
          statusCode: 200,
          message: 'Items fetched',
          data: ['a', 'b'],
          meta: { count: 2 },
        });
      });

      const res = await request(app).get('/items');
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, {
        success: true,
        message: 'Items fetched',
        data: ['a', 'b'],
        meta: { count: 2 },
      });
    });

    it('throws on invalid arguments and configurations', () => {
      const res = createMockRes();
      assert.throws(() => successResponse(null), TypeError);
      assert.throws(() => successResponse({}), TypeError);
      assert.throws(() => successResponse(res, null), TypeError);
      assert.throws(() => successResponse(res, []), TypeError);
      assert.throws(() => successResponse(res, { statusCode: 99 }), RangeError);
      assert.throws(() => successResponse(res, { statusCode: 600 }), RangeError);
      assert.throws(() => successResponse(res, { statusCode: 200.5 }), RangeError);
      assert.throws(() => successResponse(res, { message: '' }), TypeError);
      assert.throws(() => successResponse(res, { message: 123 }), TypeError);
    });
  });

  describe('errorResponse()', () => {
    it('returns default 500 error payload without empty error metadata object', () => {
      const res = createMockRes();
      errorResponse(res);

      assert.equal(res.statusCode, 500);
      assert.deepEqual(res.body, {
        success: false,
        message: 'Internal Server Error',
      });
    });

    it('includes code, details, and stack when provided', () => {
      const res = createMockRes();
      errorResponse(res, {
        statusCode: 422,
        message: 'Unprocessable entity',
        code: 'INVALID_INPUT',
        details: [{ field: 'email' }],
        stack: 'Error: stack',
      });

      assert.equal(res.statusCode, 422);
      assert.deepEqual(res.body, {
        success: false,
        message: 'Unprocessable entity',
        error: {
          code: 'INVALID_INPUT',
          details: [{ field: 'email' }],
          stack: 'Error: stack',
        },
      });
    });

    it('throws on invalid arguments and configurations', () => {
      const res = createMockRes();
      assert.throws(() => errorResponse(undefined), TypeError);
      assert.throws(() => errorResponse(res, 'bad'), TypeError);
      assert.throws(() => errorResponse(res, { statusCode: 200 }), RangeError);
      assert.throws(() => errorResponse(res, { statusCode: 399 }), RangeError);
      assert.throws(() => errorResponse(res, { statusCode: 600 }), RangeError);
      assert.throws(() => errorResponse(res, { message: '   ' }), TypeError);
    });
  });
});
