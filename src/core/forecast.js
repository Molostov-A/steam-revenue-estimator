'use strict';

const { followersSource, rankSource } = require('./wishlistSources');
const { priceFactorFor, genreFactorFor } = require('./conversion');
const { computeConfidence } = require('./confidence');

const SCENARIOS = ['pessimistic', 'base', 'optimistic'];

function geomean(values, weights) {
  const total = weights.reduce((s, w) => s + w, 0);
  if (total <= 0) return 0;
  let lnSum = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i] != null && values[i] > 0) lnSum += weights[i] * Math.log(values[i]);
  }
  return Math.exp(lnSum / total);
}

function buildSources(input, configs) {
  const sources = [];
  if (input.followers != null) sources.push(followersSource(input.followers, configs.followers));
  if (input.topRank != null) {
    const r = rankSource(input.topRank, configs.rankTable);
    if (r) sources.push(r);
  }
  return sources;
}

function attachWeights(sources, configs) {
  const w = configs.scoring.weights;
  const total = sources.reduce((s, src) => s + (w[src.id] || 0), 0);
  for (const src of sources) {
    src.weight = total > 0 ? (w[src.id] || 0) / total : 0;
  }
  return sources;
}

function forecastPurchases(input, configs) {
  const warnings = [];
  const mode = input.mode;
  let W;

  const sources = buildSources(input, configs);

  if (mode === 'manual') {
    const w = input.wishlists;
    W = { pessimistic: w, base: w, optimistic: w };
    for (const src of sources) {
      const ratio = Math.max(src.base, w) / Math.min(src.base, w);
      if (ratio > configs.scoring.divergenceRatio) {
        warnings.push({
          code: 'MANUAL_VS_SOURCE',
          source: src.id,
          message: `Заданные вишлисты (${Math.round(w)}) сильно расходятся с оценкой по ${src.id} (${Math.round(src.base)}). Проверьте введённые данные.`,
        });
      }
    }
  } else if (mode === 'auto') {
    if (sources.length === 0) {
      W = null;
      warnings.push({ code: 'NO_SOURCES', message: 'Нет доступных источников. Укажите подписчиков или позицию в топе.' });
    } else {
      if (sources.length === 2) {
        const [a, b] = sources;
        const ratio = Math.max(a.base, b.base) / Math.min(a.base, b.base);
        if (ratio > configs.scoring.divergenceRatio) {
          warnings.push({
            code: 'SOURCES_DIVERGE',
            message: `Источники сильно расходятся (подписчики: ${Math.round(a.base)}, топ: ${Math.round(b.base)}). Доверие к оценке низкое.`,
          });
        }
      }
      attachWeights(sources, configs);
      W = {
        pessimistic: geomean(sources.map(s => s.low), sources.map(s => s.weight)),
        base: geomean(sources.map(s => s.base), sources.map(s => s.weight)),
        optimistic: geomean(sources.map(s => s.high), sources.map(s => s.weight)),
      };
      if (configs.scoring.compoundWishlistUncertainty === false) {
        W = { pessimistic: W.base, base: W.base, optimistic: W.base };
      }
    }
  } else {
    throw new Error('forecastPurchases: неизвестный mode "' + mode + '"');
  }

  let purchases = null;
  if (W != null) {
    const priceFactor = priceFactorFor(input.priceUsd, configs.conversion);
    const genreFactor = genreFactorFor(input.genreGroup, configs.conversion);
    const conv = configs.conversion;
    purchases = {};
    for (const s of SCENARIOS) {
      const w = W[s];
      const month1 = Math.round(w * conv.month1[s] * priceFactor * genreFactor);
      let year1 = Math.round(w * conv.year1[s] * priceFactor * genreFactor);
      if (year1 < month1) year1 = month1;
      purchases[s] = { month1, year1 };
    }
  }

  const diverged = warnings.some(w => w.code === 'SOURCES_DIVERGE');
  const manualVsSource = warnings.some(w => w.code === 'MANUAL_VS_SOURCE');
  const rankAbove1000 = input.topRank != null && input.topRank > 1000;
  const confidence = W == null
    ? null
    : computeConfidence({ mode, sourceCount: sources.length, diverged, manualVsSource, rankAbove1000 });

  return {
    wishlists: W,
    sources,
    purchases,
    confidence,
    warnings,
  };
}

module.exports = { forecastPurchases };
