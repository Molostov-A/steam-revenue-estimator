'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { loadConfigs } = require('../src/config');
const { forecastPurchases } = require('../src/core/forecast');

const configs = loadConfigs();

test('пример из ТЗ: wishlists=50000, followers=4000', () => {
  const r = forecastPurchases({ mode: 'manual', wishlists: 50000, followers: 4000 }, configs);
  assert.strictEqual(r.purchases.pessimistic.month1, 6000);
  assert.strictEqual(r.purchases.pessimistic.year1, 12500);
  assert.strictEqual(r.purchases.base.month1, 10000);
  assert.strictEqual(r.purchases.base.year1, 20000);
  assert.strictEqual(r.purchases.optimistic.month1, 15000);
  assert.strictEqual(r.purchases.optimistic.year1, 27500);
  assert.strictEqual(r.confidence, 'high');
  assert.deepStrictEqual(r.warnings, []);
  assert.strictEqual(r.sources.length, 1);
  assert.strictEqual(r.sources[0].id, 'followers');
  assert.strictEqual(r.sources[0].base, 48000);
});

test('инвариант: year1 >= month1 для всех сценариев', () => {
  const r = forecastPurchases({ mode: 'manual', wishlists: 123 }, configs);
  for (const s of ['pessimistic', 'base', 'optimistic']) {
    assert.ok(r.purchases[s].year1 >= r.purchases[s].month1, s);
  }
});

test('инвариант: pessimistic <= base <= optimistic', () => {
  const r = forecastPurchases({ mode: 'manual', wishlists: 7777 }, configs);
  for (const p of ['month1', 'year1']) {
    assert.ok(r.purchases.pessimistic[p] <= r.purchases.base[p], p);
    assert.ok(r.purchases.base[p] <= r.purchases.optimistic[p], p);
  }
});

test('ручной режим: расхождение с источником → MANUAL_VS_SOURCE и confidence=low', () => {
  const r = forecastPurchases({ mode: 'manual', wishlists: 1000000, followers: 10 }, configs);
  assert.ok(r.warnings.some((w) => w.code === 'MANUAL_VS_SOURCE'));
  assert.strictEqual(r.confidence, 'low');
});

test('авто: один источник → confidence=low', () => {
  const r = forecastPurchases({ mode: 'auto', topRank: 100 }, configs);
  assert.strictEqual(r.confidence, 'low');
  assert.ok(r.purchases != null);
});

test('авто: два согласованных источника → confidence=medium', () => {
  const r = forecastPurchases({ mode: 'auto', topRank: 250, followers: 15000 }, configs);
  assert.strictEqual(r.confidence, 'medium');
  assert.ok(!r.warnings.some((w) => w.code === 'SOURCES_DIVERGE'));
});

test('авто: расхождение источников > 2.5 → SOURCES_DIVERGE и confidence=low', () => {
  const r = forecastPurchases({ mode: 'auto', topRank: 3, followers: 100 }, configs);
  assert.ok(r.warnings.some((w) => w.code === 'SOURCES_DIVERGE'));
  assert.strictEqual(r.confidence, 'low');
});

test('авто: нет источников → NO_SOURCES и purchases=null', () => {
  const r = forecastPurchases({ mode: 'auto' }, configs);
  assert.strictEqual(r.purchases, null);
  assert.strictEqual(r.confidence, null);
  assert.ok(r.warnings.some((w) => w.code === 'NO_SOURCES'));
});

test('авто: compoundWishlistUncertainty=false → все сценарии = base', () => {
  const c = loadConfigs();
  c.scoring.compoundWishlistUncertainty = false;
  const r = forecastPurchases({ mode: 'auto', topRank: 250 }, c);
  assert.strictEqual(r.wishlists.pessimistic, r.wishlists.base);
  assert.strictEqual(r.wishlists.optimistic, r.wishlists.base);
});

test('авто: веса источников нормированы в 1', () => {
  const r = forecastPurchases({ mode: 'auto', topRank: 250, followers: 15000 }, configs);
  const total = r.sources.reduce((s, x) => s + x.weight, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
});
