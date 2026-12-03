'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { loadConfigs } = require('../src/config');
const { followersSource, rankSource, rankBaseWishlists } = require('../src/core/wishlistSources');

const configs = loadConfigs();

test('подписчики: F=4000 → 28000 / 48000 / 80000', () => {
  const s = followersSource(4000, configs.followers);
  assert.strictEqual(s.low, 28000);
  assert.strictEqual(s.base, 48000);
  assert.strictEqual(s.high, 80000);
});

test('ранг 250 и 1000 дают ровно якорные значения', () => {
  assert.strictEqual(rankBaseWishlists(250, configs.rankTable), 191000);
  assert.strictEqual(rankBaseWishlists(1000, configs.rankTable), 44000);
});

test('ранг 500 ≈ 91 700 (допуск 1%)', () => {
  const base = rankBaseWishlists(500, configs.rankTable);
  assert.ok(Math.abs(base - 91700) / 91700 < 0.01, `base=${base}`);
});

test('интерполяция монотонна по рангу', () => {
  let prev = Infinity;
  for (let r = 1; r <= 1000; r += 10) {
    const w = rankBaseWishlists(r, configs.rankTable);
    assert.ok(w < prev, `rank ${r}: ${w} >= ${prev}`);
    prev = w;
  }
});

test('ранги 12 и 30 по порядку величины близки к 1 млн и 500 тыс.', () => {
  const r12 = rankBaseWishlists(12, configs.rankTable);
  const r30 = rankBaseWishlists(30, configs.rankTable);
  assert.ok(r12 > 400000 && r12 < 2500000, `r12=${r12}`);
  assert.ok(r30 > 200000 && r30 < 1250000, `r30=${r30}`);
});

test('ранг > maxRank → источник недоступен', () => {
  assert.strictEqual(rankSource(configs.rankTable.maxRank + 1, configs.rankTable), null);
});

test('ранг < 1 → источник недоступен', () => {
  assert.strictEqual(rankSource(0, configs.rankTable), null);
});

test('разброс: low < base < high', () => {
  const s = rankSource(500, configs.rankTable);
  assert.ok(s.low < s.base && s.base < s.high);
});
