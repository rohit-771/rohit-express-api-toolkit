'use strict';

/**
 * Wraps an async (or sync) Express route/middleware function and forwards
 * any thrown errors or rejected promises to Express `next(err)`.
 *
 * @param {Function} fn - Express route handler or middleware `(req, res, next) => Promise<*>|*`.
 * @returns {import('express').RequestHandler}
 */
function asyncHandler(fn) {
  if (typeof fn !== 'function') {
    throw new TypeError('asyncHandler expects a function');
  }

  return function asyncWrappedHandler(req, res, next) {
    try {
      return Promise.resolve(fn(req, res, next)).catch(next);
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = { asyncHandler };
