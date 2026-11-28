'use strict';

const { AppError } = require('./errors');
const { errorResponse } = require('./response');

/**
 * Creates Express middleware to handle unmatched routes (HTTP 404).
 *
 * @param {object} [options={}] - Not found handler configuration.
 * @param {string|Function} [options.message] - Custom message or `(req) => string` builder.
 * @param {boolean} [options.forwardToErrorHandler=false] - Forward an AppError(404) via `next(err)` instead of sending directly.
 * @returns {import('express').RequestHandler}
 */
function notFoundHandler(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('notFoundHandler options must be a plain object');
  }

  const { message, forwardToErrorHandler = false } = options;

  if (
    message !== undefined &&
    typeof message !== 'function' &&
    (typeof message !== 'string' || message.trim().length === 0)
  ) {
    throw new TypeError('message must be a non-empty string or a function');
  }

  if (typeof forwardToErrorHandler !== 'boolean') {
    throw new TypeError('forwardToErrorHandler must be a boolean');
  }

  return function handleNotFound(req, res, next) {
    const resolvedMessage =
      typeof message === 'function'
        ? message(req)
        : message || `Route ${req.method} ${req.originalUrl || req.url} not found`;

    if (forwardToErrorHandler) {
      return next(
        new AppError(resolvedMessage, 404, {
          code: 'NOT_FOUND',
        })
      );
    }

    return errorResponse(res, {
      statusCode: 404,
      message: resolvedMessage,
      code: 'NOT_FOUND',
    });
  };
}

module.exports = { notFoundHandler };
