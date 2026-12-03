'use strict';

const GENRE_GROUPS = ['other'];
const MAX_WISHLISTS = 50_000_000;
const MAX_TOP_RANK = 5000;

function validateManual(body) {
  const errors = [];
  const value = {};

  if (body.wishlists == null || body.wishlists === '') {
    errors.push({ code: 'REQUIRED', message: 'Укажите количество вишлистов.', field: 'wishlists' });
  } else {
    const n = Number(body.wishlists);
    if (!Number.isInteger(n) || n < 1) {
      errors.push({ code: 'INVALID', message: 'Вишлисты — целое число от 1.', field: 'wishlists' });
    } else if (n > MAX_WISHLISTS) {
      errors.push({ code: 'INVALID', message: `Вишлисты не могут превышать ${MAX_WISHLISTS}.`, field: 'wishlists' });
    } else {
      value.wishlists = n;
    }
  }

  if (body.followers != null && body.followers !== '') {
    const n = Number(body.followers);
    if (!Number.isInteger(n) || n < 0) {
      errors.push({ code: 'INVALID', message: 'Подписчики — целое число от 0.', field: 'followers' });
    } else {
      value.followers = n;
    }
  }

  if (body.topRank != null && body.topRank !== '') {
    const n = Number(body.topRank);
    if (!Number.isInteger(n) || n < 1) {
      errors.push({ code: 'INVALID', message: 'Позиция в топе — целое число от 1.', field: 'topRank' });
    } else if (n > MAX_TOP_RANK) {
      errors.push({ code: 'INVALID', message: `Позиция в топе не может превышать ${MAX_TOP_RANK}.`, field: 'topRank' });
    } else {
      value.topRank = n;
    }
  }

  if (body.priceUsd != null && body.priceUsd !== '') {
    const n = Number(body.priceUsd);
    if (!Number.isFinite(n) || n < 0) {
      errors.push({ code: 'INVALID', message: 'Цена — число от 0.', field: 'priceUsd' });
    } else {
      value.priceUsd = n;
    }
  }

  if (body.genreGroup != null && body.genreGroup !== '') {
    if (!GENRE_GROUPS.includes(body.genreGroup)) {
      errors.push({ code: 'INVALID', message: 'Неизвестная группа жанров.', field: 'genreGroup' });
    } else {
      value.genreGroup = body.genreGroup;
    }
  } else {
    value.genreGroup = 'other';
  }

  return errors.length ? { ok: false, errors } : { ok: true, value };
}

module.exports = { validateManual, GENRE_GROUPS, MAX_WISHLISTS, MAX_TOP_RANK };
