'use strict';

(function () {
  function round1(n) { return Math.round(n * 10) / 10; }

  // ---------- model: review ratio suggestion ----------
  function suggestRatio(year, price) {
    let base;
    if (!year) base = { min: 20, mode: 30, max: 55 };
    else if (year >= 2020) base = { min: 20, mode: 30, max: 45 };
    else if (year >= 2016) base = { min: 25, mode: 40, max: 60 };
    else if (year >= 2012) base = { min: 35, mode: 55, max: 85 };
    else base = { min: 45, mode: 70, max: 100 };

    let mult = 1;
    if (price != null) {
      if (price < 5) mult = 0.8;
      else if (price <= 15) mult = 1.0;
      else if (price <= 30) mult = 1.15;
      else mult = 1.3;
    }
    return {
      min: round1(base.min * mult),
      mode: round1(base.mode * mult),
      max: round1(base.max * mult),
    };
  }

  // ---------- model: steam fee ----------
  function tieredSteamFee(gross) {
    const t1 = 10_000_000, t2 = 50_000_000;
    if (gross <= t1) return gross * 0.30;
    if (gross <= t2) return t1 * 0.30 + (gross - t1) * 0.25;
    return t1 * 0.30 + (t2 - t1) * 0.25 + (gross - t2) * 0.20;
  }

  // ---------- model: single pipeline run ----------
  function runPipeline(inp, ratio, discount) {
    const r = {};
    if (inp.gross != null) {
      r.source = 'gross';
      r.gross = inp.gross;
    } else if (inp.owners != null) {
      r.source = 'owners';
      r.owners = inp.owners;
      if (inp.price != null) r.gross = r.owners * inp.price * discount;
    } else if (inp.reviews != null) {
      r.source = 'reviews';
      r.owners = inp.reviews * ratio;
      if (inp.price != null) r.gross = r.owners * inp.price * discount;
    } else {
      r.source = 'none';
    }

    if (r.gross != null) {
      r.steamFee = inp.tieredCut ? tieredSteamFee(r.gross) : r.gross * (inp.steamCut / 100);
      r.effectiveCut = r.gross > 0 ? r.steamFee / r.gross : 0;
      r.netAfterSteam = r.gross - r.steamFee;
      r.usWithholding = r.netAfterSteam * (inp.usWithholding / 100);
      r.netAfterUS = r.netAfterSteam - r.usWithholding;
      r.publisherTake = r.netAfterUS * (inp.publisher / 100);
      r.netAfterPublisher = r.netAfterUS - r.publisherTake;
      r.taxTake = r.netAfterPublisher * (inp.tax / 100);
      r.netAfterTax = r.netAfterPublisher - r.taxTake;
      r.withdrawalFee = r.netAfterTax * (inp.withdrawalFee / 100);
      r.netAfterWithdrawal = r.netAfterTax - r.withdrawalFee;
      r.refundTake = r.netAfterWithdrawal * (inp.refund / 100);
      r.devRevenue = r.netAfterWithdrawal - r.refundTake;
    }
    return r;
  }

  // ---------- model: resolve ASP override ----------
  function resolveDiscount(inp) {
    if (inp.asp != null && inp.price != null && inp.price > 0) {
      const mode = Math.min(inp.asp / inp.price, 1);
      return { min: Math.min(mode * 0.85, 1), mode, max: Math.min(mode * 1.15, 1), fromAsp: true };
    }
    return { min: inp.discountMin, mode: inp.discountMode, max: inp.discountMax, fromAsp: false };
  }

  function invalid(field, message) {
    return { error: { field, message } };
  }

  function validateRange(values, min, max) {
    return values.every(value => Number.isFinite(value) && value >= min && value <= max)
      && values[0] <= values[1] && values[1] <= values[2];
  }

  function calculate(input) {
    const inp = { ...input };
    for (const [field, label] of [['reviews', 'отзывов'], ['owners', 'владельцев']]) {
      const value = inp[field];
      if (value != null && (!Number.isSafeInteger(value) || value < 0)) {
        return invalid(field, `Количество ${label} должно быть целым неотрицательным числом.`);
      }
    }

    for (const [field, label] of [['price', 'Цена'], ['asp', 'Средняя цена продажи'], ['gross', 'Валовая выручка']]) {
      const value = inp[field];
      if (value != null && (!Number.isFinite(value) || value < 0)) {
        return invalid(field, `${label} должна быть неотрицательным числом.`);
      }
    }
    if (inp.year != null && (!Number.isInteger(inp.year) || inp.year < 1990 || inp.year > 2030)) {
      return invalid('year', 'Введите целый год релиза от 1990 до 2030.');
    }

    if (inp.reviews == null && inp.owners == null && inp.gross == null) {
      return invalid('reviews', 'Введите количество отзывов, число владельцев или валовую выручку.');
    }

    const usesReviews = inp.gross == null && inp.owners == null;
    if (usesReviews) {
      const ratioFields = ['ratioMin', 'ratioMode', 'ratioMax'];
      const ratios = ratioFields.map(field => inp[field]);
      if (ratios.every(value => value == null)) {
        const { min, mode, max } = suggestRatio(inp.year, inp.price);
        Object.assign(inp, { ratioMin: min, ratioMode: mode, ratioMax: max });
      } else {
        const missing = ratios.findIndex(value => value == null);
        if (missing !== -1) return invalid(ratioFields[missing], 'Заполните все три коэффициента продаж.');
        if (!validateRange(ratios, 1, Infinity)) {
          return invalid('ratioMin', 'Коэффициенты продаж должны быть не меньше 1 и идти по возрастанию.');
        }
      }
    }

    if (inp.gross == null && inp.price != null && !(inp.asp != null && inp.price > 0)) {
      if (!validateRange([inp.discountMin, inp.discountMode, inp.discountMax], 0.01, 1)) {
        return invalid('discountMin', 'Коэффициенты скидок должны быть от 0,01 до 1 и идти по возрастанию.');
      }
    }

    const percentages = [
      ['steamCut', 'Комиссия Steam'],
      ['usWithholding', 'Налог США'],
      ['publisher', 'Доля издателя'],
      ['tax', 'Налог'],
      ['withdrawalFee', 'Комиссия за вывод'],
      ['refund', 'Возвраты'],
    ];
    for (const [field, label] of percentages) {
      const value = inp[field];
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        return invalid(field, `${label} (допустимое значение от 0 до 100%).`);
      }
    }

    const discount = resolveDiscount(inp);
    const scenarios = {
      low: runPipeline(inp, inp.ratioMin, discount.min),
      mid: runPipeline(inp, inp.ratioMode, discount.mode),
      high: runPipeline(inp, inp.ratioMax, discount.max),
    };
    if (Object.values(scenarios).some(s => [s.owners, s.gross, s.devRevenue]
      .some(value => value != null && !Number.isFinite(value)))) {
      return invalid(inp.gross != null ? 'gross' : 'price', 'Слишком большие числа для расчёта.');
    }
    return { inp, discount, scenarios };
  }

  const model = { calculate, suggestRatio, tieredSteamFee };
  if (typeof module === 'object' && module.exports) module.exports = model;
  else window.SteamRevenueModel = model;
})();
