'use strict';

const Joi = require('joi');
const { AppError } = require('./errors');
const { errorResponse } = require('./response');

const VALID_TARGETS = ['body', 'query', 'params'];

function assertPlainObject(value, name) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${name} must be a plain object`);
  }
}

function assignValidatedValue(req, target, value) {
  if (target === 'query') {
    const descriptor = Object.getOwnPropertyDescriptor(req, 'query');
    if (!descriptor || descriptor.writable) {
      try {
        req.query = value;
        return;
      } catch (_) {
        // Express 5 defines req.query as a prototype getter; define an own property on req instead.
      }
    }

    Object.defineProperty(req, 'query', {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    return;
  }

  req[target] = value;
}

/**
 * Creates Express middleware that validates `req.body`, `req.query`, and/or `req.params`
 * using Joi schemas and returns structured 400 validation errors on failure.
 *
 * @param {object} schemas - Object containing one or more Joi schemas for `body`, `query`, or `params`.
 * @param {import('joi').Schema} [schemas.body] - Joi schema for `req.body`.
 * @param {import('joi').Schema} [schemas.query] - Joi schema for `req.query`.
 * @param {import('joi').Schema} [schemas.params] - Joi schema for `req.params`.
 * @param {object} [options={}] - Validation middleware options.
 * @param {boolean} [options.abortEarly=false] - Stop validation on first error when true.
 * @param {boolean} [options.stripUnknown=false] - Remove unknown keys from validated objects.
 * @param {boolean} [options.allowUnknown=false] - Allow unknown keys without failing validation.
 * @param {number} [options.statusCode=400] - HTTP status code returned on validation failure (400-499).
 * @param {boolean} [options.forwardToErrorHandler=false] - Forward an AppError via `next(err)` instead of responding directly.
 * @returns {import('express').RequestHandler}
 */
function validateRequest(schemas, options = {}) {
  assertPlainObject(schemas, 'schemas');
  if (options !== undefined) {
    assertPlainObject(options, 'options');
  }

  const schemaKeys = Object.keys(schemas);
  if (schemaKeys.length === 0) {
    throw new TypeError('schemas must define at least one of: body, query, params');
  }

  for (const key of schemaKeys) {
    if (!VALID_TARGETS.includes(key)) {
      throw new TypeError(`Unsupported validation target "${key}". Allowed targets: body, query, params`);
    }

    const schema = schemas[key];
    if (!Joi.isSchema(schema)) {
      throw new TypeError(`schemas.${key} must be a valid Joi schema`);
    }
  }

  const {
    abortEarly = false,
    stripUnknown = false,
    allowUnknown = false,
    statusCode = 400,
    forwardToErrorHandler = false,
  } = options;

  if (typeof abortEarly !== 'boolean') {
    throw new TypeError('abortEarly must be a boolean');
  }
  if (typeof stripUnknown !== 'boolean') {
    throw new TypeError('stripUnknown must be a boolean');
  }
  if (typeof allowUnknown !== 'boolean') {
    throw new TypeError('allowUnknown must be a boolean');
  }
  if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 499) {
    throw new RangeError('statusCode must be an integer between 400 and 499');
  }
  if (typeof forwardToErrorHandler !== 'boolean') {
    throw new TypeError('forwardToErrorHandler must be a boolean');
  }

  const joiOptions = {
    abortEarly,
    stripUnknown,
    allowUnknown,
  };

  return function requestValidator(req, res, next) {
    const validationErrors = [];

    for (const target of VALID_TARGETS) {
      const schema = schemas[target];
      if (!schema) {
        continue;
      }

      const input = req[target] === undefined ? {} : req[target];
      const { error, value } = schema.validate(input, joiOptions);

      if (error) {
        for (const detail of error.details) {
          validationErrors.push({
            target,
            field: detail.path.length > 0 ? detail.path.join('.') : target,
            message: detail.message,
            type: detail.type,
          });
        }
      } else {
        assignValidatedValue(req, target, value);
      }
    }

    if (validationErrors.length > 0) {
      if (forwardToErrorHandler) {
        return next(
          new AppError('Validation failed', statusCode, {
            code: 'VALIDATION_ERROR',
            details: validationErrors,
          })
        );
      }

      return errorResponse(res, {
        statusCode,
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: validationErrors,
      });
    }

    return next();
  };
}

module.exports = { validateRequest };
