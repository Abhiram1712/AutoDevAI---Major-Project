export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = undefined) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.status = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details) {
    super(message, 400, 'BAD_REQUEST', details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Not authorized') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict') {
    super(message, 409, 'CONFLICT');
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests, please try again later') {
    super(message, 429, 'RATE_LIMITED');
  }
}

/**
 * Classifies an arbitrary thrown error into an HTTP status code, error code, and safe message.
 */
export const classifyError = (err) => {
  if (!err) {
    return { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal Server Error' };
  }

  if (err instanceof AppError || err.isOperational) {
    return {
      statusCode: err.statusCode || 500,
      code: err.code || 'APP_ERROR',
      message: err.message,
      details: err.details,
    };
  }

  // Zod validation error
  if (err.name === 'ZodError' && Array.isArray(err.issues)) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: err.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    };
  }

  // Mongoose invalid ObjectId
  if (err.name === 'CastError') {
    return {
      statusCode: 400,
      code: 'INVALID_ID',
      message: `Invalid ${err.path || 'identifier'}`,
    };
  }

  // Mongoose schema validation
  if (err.name === 'ValidationError') {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: Object.values(err.errors || {})
        .map((e) => e.message)
        .join(', ') || 'Validation failed',
    };
  }

  // MongoDB duplicate key
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return {
      statusCode: 409,
      code: 'DUPLICATE_KEY',
      message: `Duplicate value for ${field}`,
    };
  }

  // JWT errors
  if (err.name === 'TokenExpiredError') {
    return { statusCode: 401, code: 'TOKEN_EXPIRED', message: 'Token expired' };
  }
  if (err.name === 'JsonWebTokenError') {
    return { statusCode: 401, code: 'INVALID_TOKEN', message: 'Invalid token' };
  }

  const statusCode = err.statusCode || err.status || 500;
  return {
    statusCode,
    code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
    message: statusCode >= 500 && process.env.NODE_ENV === 'production'
      ? 'Internal Server Error'
      : err.message || 'Internal Server Error',
  };
};
