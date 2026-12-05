'use strict';

const express = require('express');

function createHealthRouter({ controller }) {
  const router = express.Router();
  router.get('/healthz', controller.liveness);
  router.get('/readyz', controller.readiness);
  return router;
}

module.exports = { createHealthRouter };
