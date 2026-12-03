'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { handleRequest } = require('../server');

const fetchLocal = globalThis.fetch;

async function localServer(t) {
  const server = http.createServer(handleRequest).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close(err => err ? reject(err) : resolve());
    server.closeAllConnections();
  }));
  return (route, init) => fetchLocal(`http://127.0.0.1:${server.address().port}${route}`, init);
}

test('HTTP раздаёт клиентские файлы и API из одного origin', async t => {
  const request = await localServer(t);
  for (const route of ['/', '/wishlist.html', '/app.js', '/revenue.js', '/api-config.js', '/api/health', '/api/config']) {
    assert.equal((await request(route)).status, 200, route);
  }

  for (const route of ['/server.js', '/README.md', '/config/conversion.json']) {
    assert.equal((await request(route)).status, 404, route);
  }

  const forecast = await request('/api/forecast/manual', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wishlists: 50000, followers: 4000 }),
  });
  assert.equal(forecast.status, 200);
  assert.deepEqual((await forecast.json()).purchases.base, { month1: 10000, year1: 20000 });
});

test('Steam API использует рекомендации при недоступности сервиса отзывов', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const steamUrl = new URL(url);
    if (steamUrl.hostname === 'api.steampowered.com') return new Response(null, { status: 429 });
    const appid = steamUrl.searchParams.get('appids');
    const data = appid === '123'
      ? { recommendations: { total: 0 } }
      : { price_overview: { currency: 'USD', initial: 499, final: 499 } };
    return new Response(JSON.stringify({ [appid]: { success: true, data } }));
  });

  const request = await localServer(t);
  const withZero = await request('/api/app?appid=123');
  const withoutCounter = await request('/api/app?appid=456');
  assert.equal(withZero.status, 200);
  assert.equal((await withZero.json()).reviews.total, 0);
  assert.equal(withoutCounter.status, 200);
  const game = await withoutCounter.json();
  assert.equal(game.reviews, null);
  assert.equal(game.price.initial, 499);
});

test('Bleb получает 16 отзывов из GetAppReviews и цену $4,99 из метаданных', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const steamUrl = new URL(url);
    requests.push(steamUrl);
    if (steamUrl.hostname === 'api.steampowered.com') {
      return Response.json({ response: { query_summary: {
        total_reviews: 16,
        total_positive: 15,
        total_negative: 1,
        review_score: 7,
        review_score_desc: 'Positive',
      } } });
    }
    return Response.json({ '3081760': { success: true, data: {
      name: 'Bleb',
      price_overview: { currency: 'USD', initial: 499, final: 499 },
      release_date: { date: 'May 27, 2025', coming_soon: false },
    } } });
  });

  const request = await localServer(t);
  const response = await request('/api/app?url=' + encodeURIComponent('https://store.steampowered.com/app/3081760/Bleb/'));
  assert.equal(response.status, 200);
  const game = await response.json();
  assert.equal(game.name, 'Bleb');
  assert.deepEqual(game.reviews, { total: 16, positive: 15, negative: 1, score: 7, scoreDesc: 'Positive' });
  assert.deepEqual(game.price, { currency: 'USD', initial: 499, final: 499, discountPercent: 0 });

  const reviewRequest = requests.find(url => url.hostname === 'api.steampowered.com');
  assert.equal(reviewRequest.pathname, '/IUserReviewsService/GetAppReviews/v1/');
  const filters = JSON.parse(reviewRequest.searchParams.get('input_json'));
  assert.equal(filters.appid, 3081760);
  assert.deepEqual(filters.languages, ['all']);
  assert.equal(filters.purchase_type, 0);
});
