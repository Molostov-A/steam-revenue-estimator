const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const { loadConfigs } = require('./src/config');
const { forecastPurchases } = require('./src/core/forecast');
const { validateManual, GENRE_GROUPS, MAX_WISHLISTS } = require('./src/api/validate');

const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = process.env.PORT || 3001;
const PUBLIC_FILES = new Set([
  'index.html', 'app.js', 'revenue.js', 'api-config.js', 'style.css', 'favicon.svg',
  'wishlist.html', 'wishlist.js', 'wishlist.css',
]);

const configs = loadConfigs();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req.socket.remoteAddress || '';
}

const rateBuckets = new Map();
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

function rateLimit(ip) {
  const now = Date.now();
  const arr = rateBuckets.get(ip) || [];
  while (arr.length && arr[0] <= now - RATE_WINDOW_MS) arr.shift();
  arr.push(now);
  rateBuckets.set(ip, arr);
  return arr.length <= RATE_LIMIT;
}

function readBody(req, limit = 10_240) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('payload_too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handleForecastManual(req, res) {
  if (!rateLimit(getClientIp(req))) {
    return sendJson(res, 429, { error: { code: 'RATE_LIMITED', message: 'Слишком много запросов. Попробуйте позже.' } });
  }

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch (e) {
    const message = e.message === 'payload_too_large'
      ? 'Тело запроса слишком большое (максимум 10 КБ).'
      : 'Некорректный JSON в теле запроса.';
    return sendJson(res, 400, { error: { code: 'INVALID_JSON', message } });
  }

  const check = validateManual(body || {});
  if (!check.ok) {
    return sendJson(res, 400, { error: { code: 'VALIDATION', message: 'Ошибка валидации.', fields: check.errors } });
  }

  const input = { mode: 'manual', ...check.value };
  const result = forecastPurchases(input, configs);

  return sendJson(res, 200, {
    mode: 'manual',
    game: null,
    wishlists: result.wishlists,
    sources: result.sources,
    purchases: result.purchases,
    confidence: result.confidence,
    warnings: result.warnings,
    configVersion: configs.conversion.version,
  });
}

function handleConfig(req, res) {
  return sendJson(res, 200, {
    configVersion: configs.conversion.version,
    rankAsOf: configs.rankTable.asOf,
    genreGroups: GENRE_GROUPS,
    divergenceRatio: configs.scoring.divergenceRatio,
    maxWishlists: MAX_WISHLISTS,
  });
}

function handleHealth(req, res) {
  return sendJson(res, 200, {
    ok: true,
    uptime: Math.round(process.uptime()),
    configVersion: configs.conversion.version,
  });
}

function extractAppId(input) {
  if (!input) return null;
  const s = String(input).trim();
  if (/^\d+$/.test(s)) return s;
  try {
    const u = new URL(s);
    const m = u.pathname.match(/\/(?:app|agecheck\/app)\/(\d+)/i);
    if (m) return m[1];
  } catch (e) {
    const m = s.match(/app\/(\d+)/i);
    if (m) return m[1];
  }
  return null;
}

async function fetchJson(url, timeout = 20_000) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
      'Accept': 'application/json',
    },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    const err = new Error('Steam вернул не-JSON ответ (вероятно, ограничение запросов)');
    err.status = 502;
    throw err;
  }
}

async function getAppDetails(appid) {
  const url = `https://store.steampowered.com/api/appdetails?appids=${appid}&cc=us&l=english&filters=basic,price_overview,release_date,genres,categories,platforms,recommendations`;
  const json = await fetchJson(url);
  const entry = json && json[appid];
  if (!entry || !entry.success) {
    const err = new Error('App not found');
    err.status = 404;
    throw err;
  }
  return entry.data;
}

async function getAppReviews(appid) {
  const url = new URL('https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/');
  url.searchParams.set('input_json', JSON.stringify({
    appid: Number(appid),
    filter: 1,        // Recent
    languages: ['all'],
    review_type: 0,   // All reviews
    purchase_type: 0, // Steam purchases, as counted on the store page
    num_per_page: 1,
  }));
  const json = await fetchJson(url, 8000);
  const summary = json?.response?.query_summary;
  if (!Number.isSafeInteger(summary?.total_reviews) || summary.total_reviews < 0) return null;

  return {
    total: summary.total_reviews,
    positive: summary.total_positive ?? null,
    negative: summary.total_negative ?? null,
    score: summary.review_score ?? null,
    scoreDesc: summary.review_score_desc ?? null,
  };
}

async function handleApp(req, res, query) {
  const appid = extractAppId(query.get('url') || query.get('appid'));
  if (!appid) {
    return sendJson(res, 400, { ok: false, error: 'Не удалось определить App ID. Укажите ссылку вида https://store.steampowered.com/app/XXXX или сам App ID.' });
  }

  try {
    const [details, reviewSummary] = await Promise.all([
      getAppDetails(appid),
      getAppReviews(appid).catch(() => null),
    ]);

    const priceOverview = details.price_overview || null;
    const total = details.recommendations?.total;
    const reviews = reviewSummary ?? (Number.isSafeInteger(total) && total >= 0 ? {
      total,
      positive: null,
      negative: null,
      score: null,
      scoreDesc: null,
    } : null);

    const result = {
      ok: true,
      appid,
      name: details.name || null,
      type: details.type || null,
      isFree: !!details.is_free,
      price: priceOverview ? {
        currency: priceOverview.currency,
        initial: priceOverview.initial,          // cents
        final: priceOverview.final,              // cents
        discountPercent: priceOverview.discount_percent || 0,
      } : null,
      releaseDate: details.release_date ? details.release_date.date : null,
      comingSoon: !!(details.release_date && details.release_date.coming_soon),
      headerImage: details.header_image || null,
      genres: (details.genres || []).map(g => g.description),
      reviews,
    };
    sendJson(res, 200, result);
  } catch (err) {
    const status = err.status || 500;
    sendJson(res, status, { ok: false, error: status === 404 ? 'Игра с таким App ID не найдена на Steam.' : 'Не удалось получить данные Steam: ' + err.message });
  }
}

function handleRequest(req, res) {
  let reqUrl;
  let pathname;
  try {
    reqUrl = new URL(req.url, 'http://localhost');
    pathname = decodeURIComponent(reqUrl.pathname);
  } catch {
    return sendJson(res, 400, { ok: false, error: 'Invalid request URL' });
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    });
    return res.end();
  }

  if (req.method === 'GET' && pathname === '/api/app') {
    return handleApp(req, res, reqUrl.searchParams);
  }

  if (req.method === 'POST' && pathname === '/api/forecast/manual') {
    return handleForecastManual(req, res);
  }

  if (req.method === 'GET' && pathname === '/api/config') {
    return handleConfig(req, res);
  }

  if (req.method === 'GET' && pathname === '/api/health') {
    return handleHealth(req, res);
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  }

  const file = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!PUBLIC_FILES.has(file)) {
    return sendJson(res, 404, { ok: false, error: 'Not found' });
  }

  const fullPath = path.join(PUBLIC_DIR, file);
  fs.readFile(fullPath, (err, data) => {
    if (err) {
      return sendJson(res, 404, { ok: false, error: 'Not found' });
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(data);
  });
}

if (require.main === module) {
  const server = http.createServer(handleRequest);
  server.listen(PORT, () => {
    console.log(`Steam Revenue Estimator running at http://localhost:${server.address().port}`);
  });
}

module.exports = { handleRequest };
