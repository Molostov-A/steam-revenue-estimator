'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { loadConfigs } = require('../src/config');
const { priceFactorFor, genreFactorFor } = require('../src/core/conversion');

const configs = loadConfigs();
const conversion = configs.conversion;

test('без цены priceFactor = 1.0', () => {
  assert.strictEqual(priceFactorFor(null, conversion), 1.0);
});

test('цена в диапазонах даёт фактор из конфига', () => {
  assert.strictEqual(priceFactorFor(5, conversion), 1.0);
  assert.strictEqual(priceFactorFor(20, conversion), 1.0);
  assert.strictEqual(priceFactorFor(100, conversion), 1.0);
});

test('жанр по умолчанию и неизвестный дают 1.0', () => {
  assert.strictEqual(genreFactorFor(null, conversion), 1.0);
  assert.strictEqual(genreFactorFor('other', conversion), 1.0);
  assert.strictEqual(genreFactorFor('unknown-genre', conversion), 1.0);
});
