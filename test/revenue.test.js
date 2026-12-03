'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calculate, tieredSteamFee } = require('../public/revenue');

const settings = {
  discountMin: 0.4,
  discountMode: 0.6,
  discountMax: 0.9,
  steamCut: 30,
  publisher: 0,
  tax: 0,
  withdrawalFee: 0,
  usWithholding: 0,
  refund: 5,
};

test('пустой диапазон продаж подбирается по году и цене', () => {
  const { scenarios } = calculate({ ...settings, reviews: 100, year: 2022, price: 10 });
  assert.deepEqual(Object.values(scenarios).map(s => s.owners), [2000, 3000, 4500]);
  assert.deepEqual(Object.values(scenarios).map(s => s.gross), [8000, 18000, 40500]);
});

test('ручной расчёт проверяет числа, проценты и порядок сценариев', () => {
  for (const [fields, field] of [
    [{ reviews: 2.5 }, 'reviews'],
    [{ gross: 1000, refund: 150 }, 'refund'],
    [{ ratioMin: 10 }, 'ratioMode'],
    [{ ratioMin: 30, ratioMode: 20, ratioMax: 40 }, 'ratioMin'],
    [{ discountMin: 0.8, discountMode: 0.6, discountMax: 0.9 }, 'discountMin'],
  ]) {
    assert.equal(calculate({ ...settings, reviews: 100, price: 10, ...fields }).error.field, field);
  }
});

test('ручная выручка и владельцы переопределяют расчёт по отзывам, включая ноль', () => {
  const input = { ...settings, reviews: 100, owners: 200, price: 10 };
  assert.equal(calculate(input).scenarios.mid.gross, 1200);
  assert.equal(calculate({ ...input, gross: 0 }).scenarios.mid.devRevenue, 0);
  assert.equal(calculate({ ...settings, reviews: 0 }).scenarios.mid.owners, 0);
});

test('пониженные ставки комиссии Steam применяются к сумме выше порога', () => {
  assert.equal(tieredSteamFee(10_000_000), 3_000_000);
  assert.equal(tieredSteamFee(10_000_004), 3_000_001);
  assert.equal(tieredSteamFee(50_000_000), 13_000_000);
  assert.equal(tieredSteamFee(50_000_005), 13_000_001);
});
