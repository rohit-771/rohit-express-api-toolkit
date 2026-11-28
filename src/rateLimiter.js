'use strict';

const { errorResponse } = require('./response');

/**
 * Creates a configurable fixed-window in-memory rate limiter middleware.
 *
 * Storage Limitations & Production Considerations:
 * - State is stored in a per-process in-memory `Map`, so counters are NOT shared
 *   across multiple Node.js worker processes, containers, or server instances.
 * - Counters reset on process restart.
 * - For horizontally scaled or multi-instance production deployments, use a
 *   centralized store (e.g., Redis) or an API gateway/reverse-proxy rate limiter.
 * - Behind a reverse proxy, configure `app.set('trust proxy', ...)` so `req.ip`
 *   reflects the client IP rather than the proxy IP.
 *
 * @param {object} [options={}] - Rate limiter configuration.
 * @param {number} [options.windowMs=60000] - Time window in milliseconds (positive integer).
 * @param {number} [options.max=100] - Maximum requests allowed per key within `windowMs` (positive integer).
 * @param {string} [options.message='Too many requests, please try again later.'] - Error message returned on HTTP 429.
 * @param {number} [options.statusCode=429] - HTTP status code returned when limited (400-599).
 * @param {Function} [options.keyGenerator] - Function `(req) => string` identifying the client (defaults to `req.ip`).
 * @param {Function} [options.skip] - Optional predicate `(req, res) => boolean` to bypass rate limiting.
 * @param {boolean} [options.standardHeaders=true] - Include `X-RateLimit-*` and `Retry-After` headers.
 * @param {Function} [options.handler] - Custom handler `(req, res, next, info) => void` when limit is exceeded.
 * @returns {import('express').RequestHandler & { resetKey: Function, resetAll: Function, destroy: Function }}
 */
function rateLimiter(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('rateLimiter options must be a plain object');
  }

  const {
    windowMs = 60 * 1000,
    max = 100,
    message = 'Too many requests, please try again later.',
    statusCode = 429,
    keyGenerator = (req) => req.ip || (req.socket && req.socket.remoteAddress) || 'unknown',
    skip,
    standardHeaders = true,
    handler,
  } = options;

  if (!Number.isInteger(windowMs) || windowMs <= 0) {
    throw new RangeError('windowMs must be a positive integer');
  }

  if (!Number.isInteger(max) || max <= 0) {
    throw new RangeError('max must be a positive integer');
  }

  if (typeof message !== 'string' || message.trim().length === 0) {
    throw new TypeError('message must be a non-empty string');
  }

  if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
    throw new RangeError('statusCode must be an integer between 400 and 599');
  }

  if (typeof keyGenerator !== 'function') {
    throw new TypeError('keyGenerator must be a function');
  }

  if (skip !== undefined && typeof skip !== 'function') {
    throw new TypeError('skip must be a function');
  }

  if (typeof standardHeaders !== 'boolean') {
    throw new TypeError('standardHeaders must be a boolean');
  }

  if (handler !== undefined && typeof handler !== 'function') {
    throw new TypeError('handler must be a function');
  }

  const store = new Map();

  // Periodically remove expired entries to prevent unbounded memory growth.
  // Clamp to max 32-bit signed delay so large windowMs values do not trigger TimeoutOverflowWarning.
  const cleanupIntervalMs = Math.min(windowMs, 2147483647);
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of store.entries()) {
      if (record.resetTime <= now) {
        store.delete(key);
      }
    }
  }, cleanupIntervalMs);

  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  function middleware(req, res, next) {
    if (skip && skip(req, res)) {
      return next();
    }

    const rawKey = keyGenerator(req);
    const key = rawKey !== undefined && rawKey !== null && String(rawKey).length > 0
      ? String(rawKey)
      : 'unknown';

    const now = Date.now();
    let record = store.get(key);

    if (!record || record.resetTime <= now) {
      record = {
        count: 0,
        resetTime: now + windowMs,
      };
      store.set(key, record);
    }

    record.count += 1;

    const remaining = Math.max(0, max - record.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((record.resetTime - now) / 1000));

    if (standardHeaders) {
      res.setHeader('X-RateLimit-Limit', String(max));
      res.setHeader('X-RateLimit-Remaining', String(remaining));
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(record.resetTime / 1000)));
    }

    if (record.count > max) {
      if (standardHeaders) {
        res.setHeader('Retry-After', String(retryAfterSeconds));
      }

      if (handler) {
        return handler(req, res, next, {
          key,
          limit: max,
          current: record.count,
          remaining: 0,
          resetTime: record.resetTime,
          retryAfterSeconds,
        });
      }

      return errorResponse(res, {
        statusCode,
        message,
        code: 'RATE_LIMIT_EXCEEDED',
        details: {
          limit: max,
          windowMs,
          retryAfterSeconds,
        },
      });
    }

    return next();
  }

  middleware.resetKey = function resetKey(key) {
    store.delete(String(key));
  };

  middleware.resetAll = function resetAll() {
    store.clear();
  };

  middleware.destroy = function destroy() {
    clearInterval(cleanupTimer);
    store.clear();
  };

  return middleware;
}

module.exports = { rateLimiter };
