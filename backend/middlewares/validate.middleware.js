/**
 * Express middleware factory for Zod schema validation of req.body, req.params, and req.query.
 */
export const validate = (schemas = {}) => (req, res, next) => {
  try {
    const errors = [];

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          errors.push({
            location: part,
            path: issue.path.join('.'),
            message: issue.message,
          });
        }
      } else {
        req[part] = result.data;
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({
        message: errors[0].message || 'Validation failed',
        code: 'VALIDATION_ERROR',
        errors,
      });
    }

    return next();
  } catch (err) {
    return next(err);
  }
};
