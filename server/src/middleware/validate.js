'use strict';

const { errors } = require('../lib/errors');

function formatIssues(issues) {
  return issues
    .map((i) => {
      const path = i.path.join('.');
      return path ? `${path}: ${i.message}` : i.message;
    })
    .join('; ');
}

/**
 * Validate req[source] against a zod schema. Parsed (trimmed/coerced) values
 * are stored on req.validated[source]; failures become 400 VALIDATION_ERROR.
 */
function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(errors.validation(formatIssues(result.error.issues)));
    }
    req.validated = { ...(req.validated || {}), [source]: result.data };
    return next();
  };
}

module.exports = { validate, formatIssues };
