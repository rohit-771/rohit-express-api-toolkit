'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const Joi = require('joi');
const { validateRequest, errorHandler } = require('../src');

describe('validateRequest()', () => {
  it('validates and coerces body, query, and params together', async () => {
    const app = express();
    app.use(express.json());
    app.post(
      '/orgs/:orgId/members',
      validateRequest({
        params: Joi.object({ orgId: Joi.number().integer().positive().required() }),
        query: Joi.object({ notify: Joi.boolean().default(false) }),
        body: Joi.object({
          name: Joi.string().trim().required(),
          email: Joi.string().email().required(),
        }),
      }),
      (req, res) => {
        res.json({
          params: req.params,
          query: req.query,
          body: req.body,
        });
      }
    );

    const res = await request(app)
      .post('/orgs/42/members?notify=true')
      .send({ name: '  Alice  ', email: 'alice@example.com' });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.params, { orgId: 42 });
    assert.deepEqual(res.body.query, { notify: true });
    assert.deepEqual(res.body.body, { name: 'Alice', email: 'alice@example.com' });
  });

  it('collects errors across body, query, and params by default (abortEarly: false)', async () => {
    const app = express();
    app.use(express.json());
    app.put(
      '/items/:id',
      validateRequest({
        params: Joi.object({ id: Joi.number().integer().positive().required() }),
        query: Joi.object({ active: Joi.boolean().required() }),
        body: Joi.object({
          title: Joi.string().min(3).required(),
          price: Joi.number().positive().required(),
        }),
      }),
      (req, res) => res.json({ ok: true })
    );

    const res = await request(app)
      .put('/items/abc')
      .send({ title: 'a', price: -5 });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(res.body.message, 'Validation failed');
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.equal(res.body.error.details.length, 4);

    const targets = res.body.error.details.map((d) => `${d.target}.${d.field}`);
    assert.ok(targets.includes('params.id'));
    assert.ok(targets.includes('query.active'));
    assert.ok(targets.includes('body.title'));
    assert.ok(targets.includes('body.price'));
  });

  it('catches missing request body when body parser is absent or body is empty', async () => {
    const app = express();
    app.post(
      '/login',
      validateRequest({
        body: Joi.object({
          email: Joi.string().email().required(),
        }),
      }),
      (req, res) => res.json({ ok: true })
    );

    const res = await request(app).post('/login');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.details[0].field, 'email');
  });

  it('supports stripUnknown, allowUnknown, abortEarly, custom statusCode, and forwardToErrorHandler', async () => {
    const app = express();
    app.use(express.json());

    app.post(
      '/strip',
      validateRequest(
        {
          body: Joi.object({ name: Joi.string().required() }),
        },
        { stripUnknown: true }
      ),
      (req, res) => res.json(req.body)
    );

    app.post(
      '/forward',
      validateRequest(
        {
          body: Joi.object({
            a: Joi.string().required(),
            b: Joi.string().required(),
          }),
        },
        { abortEarly: true, statusCode: 422, forwardToErrorHandler: true }
      ),
      (req, res) => res.json({ ok: true })
    );
    app.use(errorHandler({ includeStack: false }));

    const r1 = await request(app).post('/strip').send({ name: 'Bob', extra: 'ignored' });
    assert.equal(r1.status, 200);
    assert.deepEqual(r1.body, { name: 'Bob' });

    const r2 = await request(app).post('/forward').send({});
    assert.equal(r2.status, 422);
    assert.equal(r2.body.error.code, 'VALIDATION_ERROR');
    assert.equal(r2.body.error.details.length, 1);
  });

  it('throws on invalid schemas and options', () => {
    const validSchema = Joi.object({ name: Joi.string() });
    assert.throws(() => validateRequest(null), TypeError);
    assert.throws(() => validateRequest({}), TypeError);
    assert.throws(() => validateRequest({ headers: validSchema }), TypeError);
    assert.throws(() => validateRequest({ body: { name: 'not-joi' } }), TypeError);
    assert.throws(() => validateRequest({ body: validSchema }, null), TypeError);
    assert.throws(() => validateRequest({ body: validSchema }, { abortEarly: 'no' }), TypeError);
    assert.throws(() => validateRequest({ body: validSchema }, { stripUnknown: 1 }), TypeError);
    assert.throws(() => validateRequest({ body: validSchema }, { allowUnknown: 1 }), TypeError);
    assert.throws(() => validateRequest({ body: validSchema }, { statusCode: 500 }), RangeError);
    assert.throws(() => validateRequest({ body: validSchema }, { forwardToErrorHandler: 'yes' }), TypeError);
  });
});
