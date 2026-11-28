'use strict';

/**
 * Custom operational error class with HTTP status code and optional metadata.
 */
class AppError extends Error {
  /**
   * @param {string} message - Human-readable error message.
   * @param {number} [statusCode=500] - HTTP status code (400-599).
   * @param {object} [options={}] - Additional error metadata.
   * @param {string} [options.code] - Machine-readable error code.
   * @param {*} [options.details] - Optional structured error details.
   * @param {boolean} [options.isOperational=true] - Whether the error is an expected operational error.
   */
  constructor(message, statusCode = 500, options = {}) {
    if (typeof message !== 'string' || message.trim().length === 0) {
      throw new TypeError('AppError message must be a non-empty string');
    }

    if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
      throw new RangeError('AppError statusCode must be an integer between 400 and 599');
    }

    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('AppError options must be a plain object');
    }

    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = options.code;
    this.details = options.details;
    this.isOperational = options.isOperational !== undefined ? Boolean(options.isOperational) : true;

    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

module.exports = { AppError };
