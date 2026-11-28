# rohit-express-api-toolkit

A lightweight, production-ready CommonJS middleware and utility toolkit for Express.js REST APIs. Built to eliminate boilerplate around standardized JSON responses, async error forwarding, centralized error handling, request logging, Joi schema validation, rate limiting, and 404 responses.

## Features

- **Standardized API Responses**: `successResponse()` and `errorResponse()` enforce a consistent JSON contract across all endpoints.
- **Async Error Forwarding**: `asyncHandler()` catches both rejected promises and synchronous throws and forwards them to Express error middleware.
- **Centralized Error Handling**: `errorHandler()` + `AppError` handle operational HTTP errors, malformed JSON payloads, custom hooks, and safe production masking without leaking stack traces.
- **HTTP Request Logger**: `requestLogger()` records method, URL, status code, and high-resolution response duration (`ms`) in text, JSON, or custom formats.
- **Request Validation**: `validateRequest()` validates and coerces `req.body`, `req.query`, and `req.params` using Joi (compatible with Express 4 and Express 5).
- **Rate Limiting**: `rateLimiter()` provides a configurable fixed-window rate limiter with standard `X-RateLimit-*` and `Retry-After` headers.
- **404 Middleware**: `notFoundHandler()` returns consistent JSON 404 responses or forwards to your error handler.

## Requirements

- **Node.js**: `>= 20.0.0` (required by `joi@^18.3.2`)
- **Express**: `^4.18.0 || ^5.0.0` (peer dependency)

## Installation & Setup

Install the package and its peer dependency (`express`) in your Node.js project:

```bash
npm install rohit-express-api-toolkit
```

If `express` is not already installed in your project (or you want to define validation schemas directly with `joi`), install them as well:

```bash
npm install express joi
```

## Quick Start

```js
const express = require('express');
const Joi = require('joi');
const {
  AppError,
  successResponse,
  asyncHandler,
  errorHandler,
  notFoundHandler,
  requestLogger,
  validateRequest,
  rateLimiter,
} = require('rohit-express-api-toolkit');

const app = express();
app.use(express.json());
app.use(requestLogger());
app.use('/api', rateLimiter({ windowMs: 60 * 1000, max: 100 }));

const createUserSchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).required(),
    email: Joi.string().email().required(),
  }),
};

app.post(
  '/api/users',
  validateRequest(createUserSchema),
  asyncHandler(async (req, res) => {
    const user = { id: 1, ...req.body };
    return successResponse(res, {
      statusCode: 201,
      message: 'User created',
      data: user,
    });
  })
);

app.get(
  '/api/users/:id',
  asyncHandler(async () => {
    throw new AppError('User not found', 404, { code: 'USER_NOT_FOUND' });
  })
);

app.use(notFoundHandler());
app.use(errorHandler());

app.listen(3000, () => {
  console.log('Server running on port 3000');
});
```

---

## API Reference

### `successResponse(res, [options])`

Sends a standardized JSON success response.

**Options:**
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `statusCode` | `number` | `200` | HTTP status code (`100`–`599`). |
| `message` | `string` | `'Success'` | Non-empty human-readable message. |
| `data` | `any` | `null` | Response payload. |
| `meta` | `any` | `undefined` | Optional metadata (e.g., pagination). Omitted when `undefined`. |

**Example response:**
```json
{
  "success": true,
  "message": "Users retrieved",
  "data": [{ "id": 1, "name": "Alice" }],
  "meta": { "page": 1, "limit": 10, "total": 1 }
}
```

---

### `errorResponse(res, [options])`

Sends a standardized JSON error response.

**Options:**
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `statusCode` | `number` | `500` | HTTP error status code (`400`–`599`). |
| `message` | `string` | `'Internal Server Error'` | Non-empty human-readable error message. |
| `code` | `string` | `undefined` | Machine-readable error code. |
| `details` | `any` | `undefined` | Structured error details (e.g., validation errors). |
| `stack` | `string` | `undefined` | Stack trace (recommended only outside production). |

**Example response:**
```json
{
  "success": false,
  "message": "Validation failed",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": [
      {
        "target": "body",
        "field": "email",
        "message": "\"email\" must be a valid email",
        "type": "string.email"
      }
    ]
  }
}
```

---

### `new AppError(message, [statusCode=500], [options])`

Operational error class extending `Error` for throwing expected HTTP errors inside routes/services.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `message` | `string` | required | Non-empty error message. |
| `statusCode` | `number` | `500` | HTTP error status (`400`–`599`). |
| `options.code` | `string` | `undefined` | Machine-readable error code. |
| `options.details` | `any` | `undefined` | Additional structured context. |
| `options.isOperational` | `boolean` | `true` | Marks error as expected operational failure. |

---

### `asyncHandler(fn)`

Wraps an Express route handler or middleware function `(req, res, next)` and forwards any rejected promise or synchronous throw to `next(err)`.

```js
app.get('/items', asyncHandler(async (req, res) => {
  const items = await fetchItems();
  return successResponse(res, { data: items });
}));
```

---

### `errorHandler([options])`

Centralized Express error-handling middleware `(err, req, res, next)`. Register **after** all routes and `notFoundHandler()`.

**Options:**
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `includeStack` | `boolean` | `process.env.NODE_ENV !== 'production'` | Controls whether `error.stack` is included in responses. |
| `defaultMessage` | `string` | `'Internal Server Error'` | Fallback message for non-operational `5xx` errors in production. |
| `onError` | `(err, req) => void` | `undefined` | Optional hook for external logging/monitoring. Errors thrown inside `onError` are safely ignored. |

**Behavior:**
- Detects malformed JSON body errors (`SyntaxError` from `express.json()`) and responds with `400` and `code: 'INVALID_JSON'`.
- Reads `err.statusCode` or `err.status` (`400`–`599`); defaults to `500`.
- In `production` (`NODE_ENV === 'production'`), hides stack traces and replaces non-operational `5xx` error messages with `defaultMessage`.
- Delegates to Express via `next(err)` if `res.headersSent` is already `true`.

---

### `notFoundHandler([options])`

Middleware for unmatched routes returning HTTP `404`.

**Options:**
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `message` | `string \| (req) => string` | `` `Route ${req.method} ${req.originalUrl} not found` `` | Custom 404 message or builder function. |
| `forwardToErrorHandler` | `boolean` | `false` | When `true`, passes `new AppError(message, 404, { code: 'NOT_FOUND' })` to `next(err)` instead of sending directly. |

---

### `requestLogger([options])`

Logs HTTP method, URL, status code, and response duration in milliseconds when the response finishes.

**Options:**
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `logger` | `(entry) => void` | `console.log` | Function that receives the formatted log entry. |
| `format` | `'text' \| 'json' \| (info, req, res) => any` | `'text'` | Output format (`GET /users 200 - 3.42 ms`, JSON string with timestamp, or custom formatter). |
| `skip` | `(req, res) => boolean` | `undefined` | Predicate to skip logging matching requests (e.g., health checks). |

---

### `validateRequest(schemas, [options])`

Validates `req.body`, `req.query`, and/or `req.params` against Joi schemas and assigns validated/coerced values back onto `req`.

**`schemas`:** Plain object with at least one of `body`, `query`, or `params` set to a Joi schema.

**Options:**
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `abortEarly` | `boolean` | `false` | Collects all errors across all targets when `false`. |
| `stripUnknown` | `boolean` | `false` | Strips keys not defined in the schema. |
| `allowUnknown` | `boolean` | `false` | Allows unknown keys without error. |
| `statusCode` | `number` | `400` | HTTP error status (`400`–`499`) returned on failure. |
| `forwardToErrorHandler` | `boolean` | `false` | Forward an `AppError` (`code: 'VALIDATION_ERROR'`) to `next(err)` instead of responding directly. |

---

### `rateLimiter([options])`

Fixed-window in-memory rate limiter middleware.

**Options:**
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `windowMs` | `number` | `60000` | Window duration in milliseconds (positive integer). |
| `max` | `number` | `100` | Max requests per key per window (positive integer). |
| `message` | `string` | `'Too many requests, please try again later.'` | Message returned when limit is exceeded. |
| `statusCode` | `number` | `429` | HTTP status code returned when limited (`400`–`599`). |
| `keyGenerator` | `(req) => string` | `(req) => req.ip \|\| req.socket?.remoteAddress \|\| 'unknown'` | Derives the rate-limit bucket key. |
| `skip` | `(req, res) => boolean` | `undefined` | Predicate to bypass rate limiting. |
| `standardHeaders` | `boolean` | `true` | Sets `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After` (on 429). |
| `handler` | `(req, res, next, info) => void` | `undefined` | Custom response handler when limit is exceeded. |

**Returned middleware methods:**
- `limiter.resetKey(key)` — Reset the counter for a single key.
- `limiter.resetAll()` — Clear all stored rate-limit counters.
- `limiter.destroy()` — Stop the background cleanup timer and clear the store (useful for graceful shutdown and test teardown).

---

## Error Handling Example

```js
// 1. Operational error thrown in an async route:
app.get(
  '/api/orders/:id',
  asyncHandler(async (req, res) => {
    const order = await findOrder(req.params.id);
    if (!order) {
      throw new AppError('Order not found', 404, { code: 'ORDER_NOT_FOUND' });
    }
    return successResponse(res, { data: order });
  })
);

// 2. Unexpected runtime error (in production, message becomes "Internal Server Error" and stack is omitted):
app.get('/api/crash', asyncHandler(async () => {
  throw new Error('Unexpected database timeout');
}));

// 3. Register at the end of middleware stack:
app.use(notFoundHandler());
app.use(errorHandler({
  onError(err, req) {
    console.error(`[${req.method} ${req.originalUrl}]`, err.message);
  },
}));
```

---

## Running the Example Application

```bash
npm run example
```

The server starts on `http://localhost:3000` (configurable via `PORT`). Available routes in [example/app.js](example/app.js):
- `GET /health`
- `GET /api/users?page=1&limit=10`
- `GET /api/users/:id`
- `POST /api/users` (`{ "name": "...", "email": "..." }`)
- `GET /api/error-demo`

---

## Running Tests

Tests use Node.js's built-in test runner (`node:test`) and `supertest`:

```bash
npm test
```

---

## Contributing

Contributions, bug reports, and feature suggestions are welcome!

1. Fork the repository (`https://github.com/rohitsingh991825-boop/express-api-toolkit`).
2. Create a feature branch (`git checkout -b feat/your-feature`).
3. Install dependencies (`npm install`) and make your changes following the existing CommonJS style.
4. Add or update unit/integration tests in `test/` and verify all tests pass (`npm test`).
5. Open a pull request describing your changes.

---

## Limitations & Production Considerations

- **In-Memory Rate Limiter Store**: `rateLimiter()` keeps counters in a per-process `Map`. Counters are not shared across multiple Node.js worker processes (e.g., PM2 cluster mode) or horizontally scaled containers, and counters reset on process restart. For distributed production deployments, enforce rate limits in a shared store (such as Redis) or at your API gateway / reverse proxy.
- **Reverse Proxy Client IP**: When running behind Nginx, Cloudflare, or a cloud load balancer, configure `app.set('trust proxy', 1)` (or your specific proxy topology) so `req.ip` reflects the real client IP rather than the proxy IP.
- **Production Error Mode**: Set `NODE_ENV=production` in production environments so `errorHandler()` omits stack traces and masks unexpected internal `5xx` error messages.

## License

[MIT](LICENSE)
