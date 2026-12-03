'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { validateManual } = require('../src/api/validate');

test('валидный ручной ввод', () => {
  const r = validateManual({ wishlists: 50000, followers: 4000, topRank: 100, priceUsd: 19.99, genreGroup: 'other' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.value.wishlists, 50000);
  assert.strictEqual(r.value.followers, 4000);
  assert.strictEqual(r.value.topRank, 100);
  assert.strictEqual(r.value.priceUsd, 19.99);
  assert.strictEqual(r.value.genreGroup, 'other');
});

test('жанр по умолчанию = other', () => {
  const r = validateManual({ wishlists: 10 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.value.genreGroup, 'other');
});

test('отсутствие вишлистов → REQUIRED', () => {
  const r = validateManual({});
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some((e) => e.field === 'wishlists' && e.code === 'REQUIRED'));
});

test('вишлисты < 1 → INVALID', () => {
  const r = validateManual({ wishlists: 0 });
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some((e) => e.field === 'wishlists'));
});

test('вишлисты > 50 000 000 → INVALID', () => {
  const r = validateManual({ wishlists: 50_000_001 });
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some((e) => e.field === 'wishlists'));
});

test('подписчики отрицательные → INVALID', () => {
  const r = validateManual({ wishlists: 100, followers: -5 });
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some((e) => e.field === 'followers'));
});

test('позиция в топе 0 → INVALID', () => {
  const r = validateManual({ wishlists: 100, topRank: 0 });
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some((e) => e.field === 'topRank'));
});

test('отрицательная цена → INVALID', () => {
  const r = validateManual({ wishlists: 100, priceUsd: -1 });
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some((e) => e.field === 'priceUsd'));
});

test('неизвестный жанр → INVALID', () => {
  const r = validateManual({ wishlists: 100, genreGroup: 'rpg' });
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some((e) => e.field === 'genreGroup'));
});
