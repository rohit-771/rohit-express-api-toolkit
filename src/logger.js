'use strict';

const ALLOWED_FORMATS = new Set(['text', 'json']);

/**
 * Creates HTTP request logging middleware recording method, URL, status code, and duration.
 *
 * @param {object} [options={}] - Logger configuration.
 * @param {Function} [options.logger=console.log] - Output function receiving the formatted log entry.
 * @param {'text'|'json'|Function} [options.format='text'] - Log format preset or custom formatter `(info, req, res) => *`.
 * @param {Function} [options.skip] - Optional predicate `(req, res) => boolean` to skip logging certain requests.
 * @returns {import('express').RequestHandler}
 */
function requestLogger(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('requestLogger options must be a plain object');
  }

  const {
    logger = console.log,
    format = 'text',
    skip,
  } = options;

  if (typeof logger !== 'function') {
    throw new TypeError('logger must be a function');
  }

  if (typeof format !== 'function' && !ALLOWED_FORMATS.has(format)) {
    throw new TypeError("format must be 'text', 'json', or a formatter function");
  }

  if (skip !== undefined && typeof skip !== 'function') {
    throw new TypeError('skip must be a function');
  }

  return function httpRequestLogger(req, res, next) {
    const startTime = process.hrtime.bigint();

    res.on('finish', () => {
      if (skip && skip(req, res)) {
        return;
      }

      const elapsedNs = process.hrtime.bigint() - startTime;
      const durationMs = Number((Number(elapsedNs) / 1e6).toFixed(2));
      const info = {
        method: req.method,
        url: req.originalUrl || req.url,
        statusCode: res.statusCode,
        durationMs,
      };

      let entry;
      if (typeof format === 'function') {
        entry = format(info, req, res);
      } else if (format === 'json') {
        entry = JSON.stringify({
          ...info,
          timestamp: new Date().toISOString(),
        });
      } else {
        entry = `${info.method} ${info.url} ${info.statusCode} - ${info.durationMs.toFixed(2)} ms`;
      }

      logger(entry);
    });

    next();
  };
}

module.exports = { requestLogger };
