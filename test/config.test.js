'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { loadConfigs, validateConfigs } = require('../src/config');

test('валидные конфиги проходят проверку', () => {
  const c = loadConfigs();
  assert.deepStrictEqual(validateConfigs(c), []);
});

test('нарушение монотонности rankTable ловится', () => {
  const c = loadConfigs();
  c.rankTable.anchors[3].wishlists = 9999999;
  const errors = validateConfigs(c);
  assert.ok(errors.some((e) => e.includes('rankTable')));
});

test('отрицательный коэффициент продаж отклоняется', () => {
  const c = loadConfigs();
  c.conversion.month1.pessimistic = -0.1;
  const errors = validateConfigs(c);
  assert.ok(errors.some((e) => e.includes('conversion.month1.pessimistic')));
});

test('общие продажи могут превышать число вишлистов на релизе', () => {
  const c = loadConfigs();
  c.conversion.month1.optimistic = 1.5;
  c.conversion.year1.optimistic = 2;
  assert.deepStrictEqual(validateConfigs(c), []);
});

test('pessimistic > optimistic ловится', () => {
  const c = loadConfigs();
  c.conversion.year1.pessimistic = 0.9;
  const errors = validateConfigs(c);
  assert.ok(errors.some((e) => e.includes('conversion.year1')));
});

test('версия конфига доступна', () => {
  const c = loadConfigs();
  assert.strictEqual(c.conversion.version, '0.1-provisional');
});
