'use strict';

const fs = require('fs');
const path = require('path');

const CONFIG_DIR = path.join(__dirname, '..', 'config');

function loadJson(name) {
  return JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, name), 'utf8'));
}

function validateConfigs(c) {
  const errors = [];

  // --- conversion ---
  const conv = c.conversion;
  for (const period of ['month1', 'year1']) {
    const t = conv[period];
    if (!t) {
      errors.push(`conversion.${period}: отсутствует`);
      continue;
    }
    const keys = ['pessimistic', 'base', 'optimistic'];
    for (const k of keys) {
      const v = t[k];
      if (!Number.isFinite(v) || v < 0) {
        errors.push(`conversion.${period}.${k}: должно быть конечным числом >= 0`);
      }
    }
    if (typeof t.pessimistic === 'number' && typeof t.base === 'number' && typeof t.optimistic === 'number') {
      if (!(t.pessimistic <= t.base && t.base <= t.optimistic)) {
        errors.push(`conversion.${period}: требуется pessimistic <= base <= optimistic`);
      }
    }
  }
  if (!Array.isArray(conv.priceFactor) || conv.priceFactor.length === 0) {
    errors.push('conversion.priceFactor: непустой массив обязателен');
  } else {
    conv.priceFactor.forEach((t, i) => {
      if (typeof t.factor !== 'number' || !Number.isFinite(t.factor) || t.factor < 0) {
        errors.push(`conversion.priceFactor[${i}].factor: должно быть числом >= 0`);
      }
    });
    const last = conv.priceFactor[conv.priceFactor.length - 1];
    if (last.maxUsd != null) {
      errors.push('conversion.priceFactor: последний элемент должен быть открытым (maxUsd: null)');
    }
  }
  for (const [g, v] of Object.entries(conv.genreFactor || {})) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
      errors.push(`conversion.genreFactor.${g}: должно быть числом >= 0`);
    }
  }

  // --- followers ---
  const fm = c.followers.multipliers;
  if (typeof fm.low !== 'number' || typeof fm.base !== 'number' || typeof fm.high !== 'number') {
    errors.push('followers.multipliers: low/base/high обязательны');
  } else if (!(fm.low > 0 && fm.low <= fm.base && fm.base <= fm.high)) {
    errors.push('followers.multipliers: требуется 0 < low <= base <= high');
  }

  // --- rankTable ---
  const anchors = c.rankTable.anchors;
  if (!Array.isArray(anchors) || anchors.length < 2) {
    errors.push('rankTable.anchors: минимум 2 точки');
  } else {
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      if (!(a.rank < b.rank)) {
        errors.push(`rankTable.anchors: ранги должны строго возрастать (${a.rank} >= ${b.rank})`);
      }
      if (!(a.wishlists > b.wishlists)) {
        errors.push(`rankTable.anchors: вишлисты должны строго убывать с ростом ранга (${a.wishlists} <= ${b.wishlists})`);
      }
    }
  }
  const rs = c.rankTable.rankSpread;
  if (typeof rs.low !== 'number' || typeof rs.high !== 'number' || !(rs.low > 0 && rs.low <= 1 && 1 <= rs.high)) {
    errors.push('rankTable.rankSpread: требуется 0 < low <= 1 <= high');
  }
  if (typeof c.rankTable.maxRank !== 'number' || c.rankTable.maxRank < anchors[anchors.length - 1].rank) {
    errors.push('rankTable.maxRank: должен быть числом не меньше последнего якоря');
  }

  // --- scoring ---
  const w = c.scoring.weights;
  for (const k of ['rank', 'followers']) {
    if (typeof w[k] !== 'number' || !Number.isFinite(w[k]) || w[k] < 0) {
      errors.push(`scoring.weights.${k}: должно быть числом >= 0`);
    }
  }
  if (w.rank + w.followers <= 0) {
    errors.push('scoring.weights: сумма весов должна быть > 0');
  }
  if (typeof c.scoring.divergenceRatio !== 'number' || c.scoring.divergenceRatio < 1) {
    errors.push('scoring.divergenceRatio: должно быть числом >= 1');
  }

  return errors;
}

function loadConfigs() {
  const c = {
    conversion: loadJson('conversion.json'),
    followers: loadJson('followers.json'),
    rankTable: loadJson('rankTable.json'),
    scoring: loadJson('scoring.json'),
  };
  const errors = validateConfigs(c);
  if (errors.length) {
    throw new Error('Ошибка в конфигурации:\n - ' + errors.join('\n - '));
  }
  return c;
}

module.exports = { loadConfigs, validateConfigs };
