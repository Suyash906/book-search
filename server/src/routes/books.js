'use strict';

const express = require('express');
const { validate } = require('../middleware/validate');
const { requireApiKey } = require('../middleware/apiKey');
const { searchQuerySchema, createBookSchema } = require('../validators/books');

function createBooksRouter({ controller, apiKey }) {
  const router = express.Router();
  router.get('/', validate(searchQuerySchema, 'query'), controller.search);
  router.post('/', requireApiKey(apiKey), validate(createBookSchema, 'body'), controller.create);
  return router;
}

module.exports = { createBooksRouter };
