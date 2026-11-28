'use strict';

function assertPlainObject(value, name) {
  if (value !== undefined && (value === null || typeof value !== 'object' || Array.isArray(value))) {
    throw new TypeError(`${name} must be a plain object`);
  }
}

function assertExpressResponse(res) {
  if (!res || typeof res.status !== 'function' || typeof res.json !== 'function') {
    throw new TypeError('A valid Express response object is required');
  }
}

/**
 * Sends a standardized JSON success response.
 *
 * @param {import('express').Response} res - Express response object.
 * @param {object} [options={}] - Response configuration.
 * @param {number} [options.statusCode=200] - HTTP status code (100-599).
 * @param {string} [options.message='Success'] - Human-readable success message.
 * @param {*} [options.data=null] - Response payload data.
 * @param {object} [options.meta] - Optional metadata (e.g., pagination info).
 * @returns {import('express').Response}
 */
function successResponse(res, options = {}) {
  assertExpressResponse(res);
  assertPlainObject(options, 'options');

  const {
    statusCode = 200,
    message = 'Success',
    data = null,
    meta,
  } = options;

  if (!Number.isInteger(statusCode) || statusCode < 100 || statusCode > 599) {
    throw new RangeError('statusCode must be an integer between 100 and 599');
  }

  if (typeof message !== 'string' || message.trim().length === 0) {
    throw new TypeError('message must be a non-empty string');
  }

  const payload = {
    success: true,
    message,
    data,
  };

  if (meta !== undefined) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}

/**
 * Sends a standardized JSON error response.
 *
 * @param {import('express').Response} res - Express response object.
 * @param {object} [options={}] - Error response configuration.
 * @param {number} [options.statusCode=500] - HTTP error status code (400-599).
 * @param {string} [options.message='Internal Server Error'] - Human-readable error message.
 * @param {string} [options.code] - Machine-readable error code.
 * @param {*} [options.details] - Optional structured error details.
 * @param {string} [options.stack] - Optional stack trace (for non-production environments).
 * @returns {import('express').Response}
 */
function errorResponse(res, options = {}) {
  assertExpressResponse(res);
  assertPlainObject(options, 'options');

  const {
    statusCode = 500,
    message = 'Internal Server Error',
    code,
    details,
    stack,
  } = options;

  if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
    throw new RangeError('statusCode must be an integer between 400 and 599');
  }

  if (typeof message !== 'string' || message.trim().length === 0) {
    throw new TypeError('message must be a non-empty string');
  }

  const payload = {
    success: false,
    message,
  };

  const errorMeta = {};
  if (code !== undefined) {
    errorMeta.code = code;
  }
  if (details !== undefined) {
    errorMeta.details = details;
  }
  if (stack !== undefined) {
    errorMeta.stack = stack;
  }

  if (Object.keys(errorMeta).length > 0) {
    payload.error = errorMeta;
  }

  return res.status(statusCode).json(payload);
}

module.exports = {
  successResponse,
  errorResponse,
};
