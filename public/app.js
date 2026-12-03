'use strict';

const API_BASE = window.STEAM_ESTIMATOR_API || '';
const { calculate, suggestRatio } = window.SteamRevenueModel;
const MANUAL_FIELDS = [
  'reviews', 'price', 'asp', 'owners', 'gross', 'year', 'ratioMin', 'ratioMode', 'ratioMax',
  'discountMin', 'discountMode', 'discountMax', 'steamCut', 'publisher', 'tax',
  'withdrawalFee', 'usWithholding', 'refund',
];
let activeMode = 'link';
let linkRequest = 0;
let linkInputs = null;
let linkResult = null;
let manualResult = null;

// ---------- helpers ----------
const $ = (id) => document.getElementById(id);

function num(id) {
  const v = $(id).value.trim();
  if (v === '') return null;
  const n = Number(v.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function money(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  return '$' + Math.round(v).toLocaleString('ru-RU');
}

function unitPrice(value) {
  return '$' + value.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtInt(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  return Math.round(v).toLocaleString('ru-RU');
}

// ---------- tax presets ----------
const TAX_PRESETS = {
  none:    { tax: 0,  us: 0,  fee: 0, label: 'Без налогов' },
  ru_ndfl: { tax: 13, us: 30, fee: 2, label: 'Россия — физлицо (НДФЛ 13%)' },
  ru_npd:  { tax: 6,  us: 30, fee: 2, label: 'Россия — самозанятый (НПД 6%)' },
  ru_ip6:  { tax: 6,  us: 30, fee: 2, label: 'Россия — ИП (УСН 6%)' },
  ru_ip15: { tax: 15, us: 30, fee: 2, label: 'Россия — ИП (УСН 15%)' },
  custom:  { tax: null, us: null, fee: 2, label: 'Свой вариант' },
};

// ---------- collect inputs ----------
function collectInputs() {
  const inp = {
    reviews: num('reviews'),
    price: num('price'),
    asp: num('asp'),
    owners: num('owners'),
    gross: num('gross'),
    year: num('year'),
    ratioMin: num('ratioMin'),
    ratioMode: num('ratioMode'),
    ratioMax: num('ratioMax'),
    discountMin: num('discountMin') ?? 0.4,
    discountMode: num('discountMode') ?? 0.6,
    discountMax: num('discountMax') ?? 0.9,
    steamCut: num('steamCut') ?? 30,
    publisher: num('publisher') ?? 0,
    tax: num('tax') ?? 0,
    withdrawalFee: num('withdrawalFee') ?? 0,
    usWithholding: num('usWithholding') ?? 0,
    taxMode: $('taxMode').value,
    refund: num('refund') ?? 5,
    tieredCut: $('tieredCut').checked,
  };
  return inp;
}

// ---------- render ----------
function render(result) {
  const { inp, discount, scenarios } = result;
  const mid = scenarios.mid;

  const showOwners = mid.owners != null;
  const showGross = mid.gross != null;
  const showNet = mid.devRevenue != null;

  $('results').classList.remove('hidden');

  // cards
  [['low', 'res-low', 'res-low-owners'], ['mid', 'res-mid', 'res-mid-owners'], ['high', 'res-high', 'res-high-owners']]
    .forEach(([key, valueId, subId]) => {
      const s = scenarios[key];
      const valEl = $(valueId);
      const subEl = $(subId);
      if (showNet) valEl.textContent = money(s.devRevenue);
      else if (showGross) valEl.textContent = money(s.gross);
      else valEl.textContent = '—';

      const parts = [];
      if (s.owners != null) parts.push('Владельцев ≈ ' + fmtInt(s.owners));
      if (showNet) parts.push('Валовая ≈ ' + money(s.gross));
      subEl.textContent = parts.join(' · ');
    });

  // formula
  $('formula-text').textContent = buildFormula(inp, discount, showOwners, showGross, showNet);

  // steps
  $('steps-text').textContent = buildSteps(inp, discount, mid, showOwners, showGross, showNet);
}

function buildFormula(inp, discount, showOwners, showGross, showNet) {
  const L = [];
  const usesReviews = inp.gross == null && inp.owners == null;
  L.push('Общая модель (Boxleiter / review-to-sales):');
  L.push('');
  if (usesReviews && showOwners) L.push('  владельцы      ≈ отзывы × ratio');
  if (inp.gross == null && showGross) L.push('  валовая выручка ≈ владельцы × цена × коэффициент_скидок');
  if (showNet) {
    L.push('  комиссия Steam  = валовая × ' + (inp.tieredCut ? '30%/25%/20% (пороговая)' : inp.steamCut + '%'));
    L.push('  налог США       = (валовая − Steam) × ' + inp.usWithholding + '%');
    L.push('  издатель        = (… − Steam − налог США) × ' + inp.publisher + '%');
    L.push('  налоги (РФ)     = (… − издатель) × ' + inp.tax + '%');
    L.push('  вывод/конвертация = (… − налоги) × ' + inp.withdrawalFee + '%');
    L.push('  возвраты        = (… − вывод) × ' + inp.refund + '%');
    L.push('  доход разработчика = валовая − все вычеты');
  }
  L.push('');
  L.push('Использованные значения для расчёта:');
  if (usesReviews) {
    L.push('  отзывы      = ' + fmtInt(inp.reviews));
    L.push('  ratio       = ' + inp.ratioMin + ' / ' + inp.ratioMode + ' / ' + inp.ratioMax + '  (мин / вероятно / макс)');
  }
  if (inp.gross == null && inp.owners != null) L.push('  владельцы   = ' + fmtInt(inp.owners) + ' (задано вручную)');
  if (inp.gross != null) L.push('  валовая     = ' + money(inp.gross) + ' (задано вручную)');
  if (inp.gross == null) {
    L.push('  цена        = ' + (inp.price != null ? unitPrice(inp.price) : 'не задана'));
    L.push('  скидки      = ' + (discount.fromAsp ? 'по ASP: ' + unitPrice(inp.asp) + ' → доля ' + (discount.mode * 100).toFixed(1) + '%'
      : (discount.min * 100).toFixed(0) + '% / ' + (discount.mode * 100).toFixed(0) + '% / ' + (discount.max * 100).toFixed(0) + '%'));
  }
  if (showNet) {
    L.push('  Steam       = ' + inp.steamCut + '%' + (inp.tieredCut ? ' (с понижением 25%/20%)' : ''));
    L.push('  издатель    = ' + inp.publisher + '%');
    L.push('  налоговый режим = ' + (TAX_PRESETS[inp.taxMode] ? TAX_PRESETS[inp.taxMode].label : 'свой'));
    L.push('  налог США   = ' + inp.usWithholding + '%');
    L.push('  налоги (РФ) = ' + inp.tax + '%');
    L.push('  вывод/конв. = ' + inp.withdrawalFee + '%');
    L.push('  возвраты    = ' + inp.refund + '%');
  }
  if (usesReviews) {
    L.push('');
    L.push('Разброс владельцев задан диапазоном продаж на отзыв. Разброс выручки также учитывает скидки.');
  } else if (inp.gross == null && showGross) {
    L.push('');
    L.push('Разброс выручки задан диапазоном коэффициентов скидок.');
  }
  return L.join('\n');
}

function buildSteps(inp, discount, mid, showOwners, showGross, showNet) {
  const L = [];
  const ownersText = mid.owners != null ? fmtInt(mid.owners) : 'неизвестно';

  if (inp.gross != null) {
    L.push('1. Валовая выручка задана вручную: ' + money(inp.gross));
  } else if (inp.owners != null) {
    L.push('1. Владельцы заданы вручную: ' + fmtInt(inp.owners));
    if (showGross) L.push('2. Валовая = ' + fmtInt(inp.owners) + ' × ' + unitPrice(inp.price) + ' × ' + (discount.mode * 100).toFixed(1) + '% = ' + money(mid.gross));
  } else if (inp.reviews != null) {
    L.push('1. Владельцы ≈ ' + fmtInt(inp.reviews) + ' (отзывы) × ' + inp.ratioMode + ' (ratio) = ' + ownersText);
    if (showGross) L.push('2. Валовая ≈ ' + ownersText + ' × ' + unitPrice(inp.price) + ' × ' + (discount.mode * 100).toFixed(1) + '% (скидки) = ' + money(mid.gross));
  }

  if (showNet) {
    let n = inp.gross == null ? 3 : 2;
    L.push(n + '. Комиссия Steam = ' + money(mid.steamFee) + ' (эффективно ' + (mid.effectiveCut * 100).toFixed(1) + '%)');
    n++;
    L.push(n + '. После Steam = ' + money(mid.netAfterSteam));
    n++;
    if (inp.usWithholding > 0) {
      L.push(n + '. Налог США (withholding ' + inp.usWithholding + '%) = ' + money(mid.usWithholding) + ' → ' + money(mid.netAfterUS));
      n++;
    }
    if (inp.publisher > 0) {
      L.push(n + '. Издатель (' + inp.publisher + '%) = ' + money(mid.publisherTake) + ' → ' + money(mid.netAfterPublisher));
      n++;
    }
    if (inp.tax > 0) {
      L.push(n + '. Налоги (' + inp.tax + '%) = ' + money(mid.taxTake) + ' → ' + money(mid.netAfterTax));
      n++;
    }
    if (inp.withdrawalFee > 0) {
      L.push(n + '. Вывод/конвертация (' + inp.withdrawalFee + '%) = ' + money(mid.withdrawalFee) + ' → ' + money(mid.netAfterWithdrawal));
      n++;
    }
    L.push(n + '. Возвраты (' + inp.refund + '%) = ' + money(mid.refundTake));
    L.push('');
    L.push('Итог (наиболее вероятный доход разработчика): ' + money(mid.devRevenue));
  } else {
    L.push('');
    L.push('Для оценки выручки укажите базовую цену или задайте валовую выручку напрямую.');
  }
  return L.join('\n');
}

// ---------- URL mode ----------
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

function resetLink() {
  linkRequest++;
  linkInputs = null;
  linkResult = null;
  $('url-status').className = 'status';
  $('url-status').textContent = '';
  $('fetched-meta').classList.add('hidden');
  $('fetched-meta').replaceChildren();
  $('complete-manually').classList.add('hidden');
  if (activeMode === 'link') showResult(null);
}

function showResult(result) {
  if (result) render(result);
  else $('results').classList.add('hidden');
}

function renderGame(data) {
  const meta = $('fetched-meta');
  const name = document.createElement('strong');
  name.textContent = data.name || 'Игра';

  if (data.headerImage && /^https:\/\//i.test(data.headerImage)) {
    const img = document.createElement('img');
    img.src = data.headerImage;
    img.className = 'game-img';
    img.alt = '';
    meta.append(img);
  }
  meta.append(name);

  const tags = [data.type];
  if (data.releaseDate) tags.push('релиз: ' + data.releaseDate);
  if (data.genres?.length) tags.push(data.genres.join(', '));
  if (data.isFree) tags.push('Free to Play');
  if (data.price?.discountPercent > 0) tags.push('скидка сейчас ' + data.price.discountPercent + '%');
  const details = tags.filter(Boolean).join(' · ');
  if (details) {
    const span = document.createElement('span');
    span.className = 'tags';
    span.textContent = ' (' + details + ')';
    meta.append(span);
  }
  meta.classList.remove('hidden');
}

async function fetchApp() {
  resetLink();
  const request = linkRequest;
  const url = $('url-input').value.trim();
  const status = $('url-status');
  const appid = extractAppId(url);
  if (!appid) {
    status.className = 'status error';
    status.textContent = url ? 'Не удалось определить App ID из ссылки.' : 'Введите ссылку или App ID.';
    return;
  }

  status.textContent = 'Загружаю данные Steam…';
  let data;
  try {
    const res = await fetch(API_BASE + '/api/app?appid=' + appid, { signal: AbortSignal.timeout(25000) });
    data = await res.json();
    if (request !== linkRequest) return;
    if (!res.ok || !data?.ok) {
      status.className = 'status error';
      status.textContent = (typeof data?.error === 'string' ? data.error : 'Сервер не вернул данные игры.')
        + ' Данные можно ввести вручную.';
      return;
    }
  } catch {
    if (request !== linkRequest) return;
    status.className = 'status error';
    status.textContent = 'Не удалось загрузить данные Steam. Данные можно ввести вручную.';
    return;
  }

  const total = data.reviews?.total;
  const cents = data.price?.initial;
  const year = String(data.releaseDate || '').match(/\b(\d{4})\b/);
  const releaseYear = year ? Number(year[1]) : null;
  linkInputs = {
    reviews: Number.isSafeInteger(total) && total >= 0 ? total : null,
    price: !data.isFree && data.price?.currency === 'USD' && Number.isFinite(cents) && cents >= 0 ? cents / 100 : null,
    year: releaseYear >= 1990 && releaseYear <= 2030 ? releaseYear : null,
  };

  renderGame(data);
  $('complete-manually').classList.remove('hidden');
  const missing = [];
  if (linkInputs.reviews == null) missing.push('число отзывов');
  if (linkInputs.price == null) missing.push('базовую цену в USD');
  if (linkInputs.year == null) missing.push('год релиза');
  const input = {
    ...collectInputs(),
    ...linkInputs,
    gross: null,
    owners: null,
    asp: null,
    ratioMin: null,
    ratioMode: null,
    ratioMax: null,
  };
  if (linkInputs.reviews != null) {
    const result = calculate(input);
    if (result.error) {
      status.className = 'status error';
      status.textContent = result.error.message + ' Проверьте параметры во вкладке «Вручную».';
      return;
    }
    linkResult = result;
  }

  status.className = 'status ok';
  status.textContent = missing.length
    ? 'Steam не вернул ' + missing.join(', ') + '. Эти данные можно дополнить вручную.'
    : 'Данные загружены.';
  if (activeMode === 'link' && linkResult) {
    showResult(linkResult);
    $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function completeManually() {
  if (!linkInputs) return;
  for (const [field, value] of Object.entries(linkInputs)) {
    $(field).value = value ?? '';
  }
  for (const field of ['gross', 'owners', 'asp', 'ratioMin', 'ratioMode', 'ratioMax']) {
    $(field).value = '';
  }
  manualResult = null;
  clearManualError();
  switchTab('manual');
  const missing = ['reviews', 'price', 'year'].find(field => linkInputs[field] == null);
  $(missing || 'calc-btn').focus();
}

function applyRatioSuggestion() {
  const r = suggestRatio(num('year'), num('price'));
  $('ratioMin').value = r.min;
  $('ratioMode').value = r.mode;
  $('ratioMax').value = r.max;
}

// ---------- manual mode ----------
function clearManualError() {
  $('manual-status').textContent = '';
  for (const field of MANUAL_FIELDS) $(field).removeAttribute('aria-invalid');
}

function showManualError(field, message) {
  manualResult = null;
  showResult(null);
  $('manual-status').textContent = message;
  $(field).setAttribute('aria-invalid', 'true');
  $(field).focus();
}

function onCalculate() {
  clearManualError();
  const badInput = MANUAL_FIELDS.find(field => $(field).validity.badInput);
  if (badInput) {
    showManualError(badInput, 'Введите корректное число в выделенное поле.');
    return;
  }
  const result = calculate(collectInputs());
  if (result.error) {
    showManualError(result.error.field, result.error.message);
    return;
  }
  manualResult = result;
  showResult(result);
}

function onTaxModeChange() {
  const mode = $('taxMode').value;
  const p = TAX_PRESETS[mode];
  if (p && p.tax != null) {
    $('tax').value = p.tax;
    $('tax').disabled = true;
  } else {
    $('tax').disabled = false;
  }
  if (mode && mode !== 'custom') {
    $('withdrawalFee').value = p.fee;
    $('usWithholding').value = p.us;
  }
}

function onClear() {
  ['reviews', 'price', 'year', 'asp', 'owners', 'gross', 'ratioMin', 'ratioMode', 'ratioMax', 'url-input']
    .forEach(id => $(id).value = '');
  $('steamCut').value = 30;
  $('publisher').value = 0;
  $('tax').value = 0;
  $('refund').value = 5;
  $('taxMode').value = 'ru_ip6';
  $('withdrawalFee').value = 0;
  $('usWithholding').value = 0;
  $('tieredCut').checked = true;
  $('discountMin').value = 0.4;
  $('discountMode').value = 0.6;
  $('discountMax').value = 0.9;
  resetLink();
  manualResult = null;
  clearManualError();
  showResult(null);
  onTaxModeChange();
}

// ---------- init ----------
function init() {
  $('tab-link').addEventListener('click', () => switchTab('link'));
  $('tab-manual').addEventListener('click', () => switchTab('manual'));
  $('fetch-btn').addEventListener('click', fetchApp);
  $('url-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') fetchApp(); });
  $('url-input').addEventListener('input', resetLink);
  $('complete-manually').addEventListener('click', completeManually);
  $('ratio-suggest').addEventListener('click', applyRatioSuggestion);
  $('calc-btn').addEventListener('click', onCalculate);
  $('clear-btn').addEventListener('click', onClear);
  $('taxMode').addEventListener('change', onTaxModeChange);

  onClear();
  switchTab('link');
}

function switchTab(mode) {
  activeMode = mode;
  const link = mode === 'link';
  $('tab-link').classList.toggle('active', link);
  $('tab-manual').classList.toggle('active', !link);
  $('tab-link').setAttribute('aria-selected', link);
  $('tab-manual').setAttribute('aria-selected', !link);
  $('panel-link').classList.toggle('active', link);
  $('panel-manual').classList.toggle('active', !link);
  showResult(link ? linkResult : manualResult);
}

init();
