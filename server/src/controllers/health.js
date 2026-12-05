'use strict';

const { errors } = require('../lib/errors');

function createHealthController({ isDbReady }) {
  return {
    liveness(_req, res) {
      res.set('Cache-Control', 'no-store');
      res.status(200).json({ status: 'ok' });
    },
    readiness(_req, res, next) {
      if (!isDbReady()) return next(errors.notReady('Database not connected'));
      res.set('Cache-Control', 'no-store');
      return res.status(200).json({ status: 'ready' });
    },
  };
}

module.exports = { createHealthController };
