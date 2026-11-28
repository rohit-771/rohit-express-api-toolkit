'use strict';

const express = require('express');
const Joi = require('joi');

// In an external project, import from 'rohit-express-api-toolkit' instead of '../src'.
const {
  AppError,
  successResponse,
  asyncHandler,
  errorHandler,
  notFoundHandler,
  requestLogger,
  validateRequest,
  rateLimiter,
} = require('../src');

// Sample in-memory dataset for demonstration purposes.
const initialUsers = [
  { id: 1, name: 'Alice Johnson', email: 'alice@example.com' },
  { id: 2, name: 'Bob Smith', email: 'bob@example.com' },
];

const listUsersSchema = {
  query: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(50).default(10),
  }),
};

const userParamsSchema = {
  params: Joi.object({
    id: Joi.number().integer().positive().required(),
  }),
};

const createUserSchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(100).required(),
    email: Joi.string().trim().email().required(),
  }),
};

/**
 * Builds and configures an example Express application using rohit-express-api-toolkit.
 *
 * @param {object} [options={}]
 * @param {boolean} [options.enableLogging=true] - Toggle HTTP request logging.
 * @param {object} [options.rateLimit] - Optional overrides for rateLimiter().
 * @returns {import('express').Express}
 */
function createApp(options = {}) {
  const { enableLogging = true, rateLimit = {} } = options;
  const app = express();
  const users = initialUsers.map((user) => ({ ...user }));

  app.use(express.json());

  if (enableLogging) {
    app.use(requestLogger({ format: 'text' }));
  }

  // Apply rate limiting across /api routes.
  const apiLimiter = rateLimiter({
    windowMs: 60 * 1000,
    max: 100,
    ...rateLimit,
  });
  app.use('/api', apiLimiter);

  app.get('/health', (req, res) => {
    return successResponse(res, {
      message: 'Service is healthy',
      data: { status: 'ok', uptime: process.uptime() },
    });
  });

  app.get(
    '/api/users',
    validateRequest(listUsersSchema),
    asyncHandler(async (req, res) => {
      const { page, limit } = req.query;
      const offset = (page - 1) * limit;
      const paginatedUsers = users.slice(offset, offset + limit);

      return successResponse(res, {
        message: 'Users retrieved successfully',
        data: paginatedUsers,
        meta: {
          page,
          limit,
          total: users.length,
        },
      });
    })
  );

  app.get(
    '/api/users/:id',
    validateRequest(userParamsSchema),
    asyncHandler(async (req, res) => {
      const userId = Number(req.params.id);
      const user = users.find((entry) => entry.id === userId);

      if (!user) {
        throw new AppError(`User with id ${userId} was not found`, 404, {
          code: 'USER_NOT_FOUND',
        });
      }

      return successResponse(res, {
        message: 'User retrieved successfully',
        data: user,
      });
    })
  );

  app.post(
    '/api/users',
    validateRequest(createUserSchema),
    asyncHandler(async (req, res) => {
      const { name, email } = req.body;
      const existing = users.find((entry) => entry.email.toLowerCase() === email.toLowerCase());

      if (existing) {
        throw new AppError('A user with this email already exists', 409, {
          code: 'DUPLICATE_EMAIL',
        });
      }

      const newUser = {
        id: users.length > 0 ? users[users.length - 1].id + 1 : 1,
        name,
        email,
      };
      users.push(newUser);

      return successResponse(res, {
        statusCode: 201,
        message: 'User created successfully',
        data: newUser,
      });
    })
  );

  app.get(
    '/api/error-demo',
    asyncHandler(async () => {
      throw new Error('Unexpected simulated database failure');
    })
  );

  // 404 handler for unmatched routes.
  app.use(notFoundHandler());

  // Centralized error handler (must be registered last).
  app.use(errorHandler());

  app.locals.apiLimiter = apiLimiter;
  return app;
}

module.exports = { createApp };
