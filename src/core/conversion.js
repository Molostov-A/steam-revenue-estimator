'use strict';

function priceFactorFor(priceUsd, conversion) {
  if (priceUsd == null || !Array.isArray(conversion.priceFactor)) return 1.0;
  for (const tier of conversion.priceFactor) {
    if (tier.maxUsd == null || priceUsd <= tier.maxUsd) return tier.factor;
  }
  return 1.0;
}

function genreFactorFor(genreGroup, conversion) {
  if (genreGroup == null || !conversion.genreFactor) return 1.0;
  const f = conversion.genreFactor[genreGroup];
  return f != null ? f : 1.0;
}

module.exports = { priceFactorFor, genreFactorFor };
