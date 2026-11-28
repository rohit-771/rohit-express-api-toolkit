'use strict';

const { errorResponse } = require('./response');

function resolveStatusCode(err) {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return 400;
  }

  const candidate = err && (err.statusCode !== undefined ? err.statusCode : err.status);
  if (Number.isInteger(candidate) && candidate >= 400 && candidate <= 599) {
    return candidate;
  }

  return 500;
}

/**
 * Creates centralized Express error-handling middleware.
 *
 * @param {object} [options={}] - Error handler configuration.
 * @param {boolean} [options.includeStack] - Override stack trace inclusion (defaults to `process.env.NODE_ENV !== 'production'`).
 * @param {string} [options.defaultMessage='Internal Server Error'] - Fallback message for unexpected server errors in production.
 * @param {Function} [options.onError] - Optional callback `(err, req) => void` invoked when an error is handled.
 * @returns {import('express').ErrorRequestHandler}
 */
function errorHandler(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('errorHandler options must be a plain object');
  }

  const {
    includeStack,
    defaultMessage = 'Internal Server Error',
    onError,
  } = options;

  if (includeStack !== undefined && typeof includeStack !== 'boolean') {
    throw new TypeError('includeStack must be a boolean');
  }

  if (typeof defaultMessage !== 'string' || defaultMessage.trim().length === 0) {
    throw new TypeError('defaultMessage must be a non-empty string');
  }

  if (onError !== undefined && typeof onError !== 'function') {
    throw new TypeError('onError must be a function');
  }

  return function centralizedErrorHandler(err, req, res, next) {
    if (res.headersSent) {
      return next(err);
    }

    const normalizedErr = err instanceof Error ? err : new Error(typeof err === 'string' ? err : defaultMessage);

    if (onError) {
      try {
        onError(normalizedErr, req);
      } catch (_) {
        // Never allow an external error hook to crash the error response pipeline.
      }
    }

    const isProduction = process.env.NODE_ENV === 'production';
    const shouldIncludeStack = includeStack !== undefined ? includeStack : !isProduction;
    const isJsonSyntaxError =
      normalizedErr instanceof SyntaxError &&
      normalizedErr.status === 400 &&
      'body' in normalizedErr;

    const statusCode = resolveStatusCode(normalizedErr);
    const isServerError = statusCode >= 500;
    const isOperational = Boolean(normalizedErr.isOperational);
    const maskInternalError = isServerError && isProduction && !isOperational;

    let message;
    if (isJsonSyntaxError) {
      message = 'Invalid JSON payload';
    } else if (maskInternalError) {
      message = defaultMessage;
    } else if (typeof normalizedErr.message === 'string' && normalizedErr.message.trim().length > 0) {
      message = normalizedErr.message;
    } else {
      message = isServerError ? defaultMessage : 'Request failed';
    }

    const code = isJsonSyntaxError
      ? 'INVALID_JSON'
      : maskInternalError
        ? undefined
        : normalizedErr.code;
    const details = maskInternalError ? undefined : normalizedErr.details;
    const stack = shouldIncludeStack ? normalizedErr.stack : undefined;

    return errorResponse(res, {
      statusCode,
      message,
      code,
      details,
      stack,
    });
  };
}

module.exports = { errorHandler };
