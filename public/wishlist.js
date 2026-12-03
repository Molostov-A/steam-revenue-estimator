'use strict';

const API_BASE = window.STEAM_ESTIMATOR_API || '';
const FIELDS = ['wishlists', 'followers', 'topRank'];
let forecastRequest = 0;

const $ = (id) => document.getElementById(id);

function num(id) {
  const v = $(id).value.trim();
  if (v === '') return null;
  const n = Number(v.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function fmtInt(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  return Math.round(v).toLocaleString('ru-RU');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function buildBody() {
  const body = {};
  for (const field of FIELDS) {
    const value = num(field);
    if (value != null) body[field] = value;
  }
  return body;
}

async function onSubmit() {
  const request = ++forecastRequest;
  const status = $('status');
  status.className = 'status';
  $('results').classList.add('hidden');

  const badInput = FIELDS.find(field => $(field).validity.badInput);
  if (badInput) {
    status.className = 'status error';
    status.textContent = 'Введите корректное число.';
    $(badInput).focus();
    return;
  }

  const body = buildBody();
  if (body.wishlists == null) {
    status.className = 'status error';
    status.textContent = 'Укажите количество вишлистов.';
    return;
  }

  status.textContent = 'Считаю…';
  try {
    const res = await fetch(API_BASE + '/api/forecast/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    if (request !== forecastRequest) return;
    if (!res.ok) {
      status.className = 'status error';
      if (data.error && data.error.fields && data.error.fields.length) {
        status.textContent = data.error.fields.map((f) => f.message).join(' ');
      } else if (data.error && data.error.message) {
        status.textContent = data.error.message;
      } else {
        status.textContent = 'Ошибка сервера (' + res.status + ').';
      }
      return;
    }
    status.className = 'status ok';
    status.textContent = 'Готово.';
    render(data);
  } catch {
    if (request !== forecastRequest) return;
    status.className = 'status error';
    status.textContent = 'Не удалось получить ответ. Проверьте соединение или сервер.';
  }
}

function setCell(id, v) {
  $(id).textContent = fmtInt(v);
}

function render(data) {
  $('results').classList.remove('hidden');

  if (data.purchases) {
    setCell('m-pes', data.purchases.pessimistic.month1);
    setCell('m-base', data.purchases.base.month1);
    setCell('m-opt', data.purchases.optimistic.month1);
    setCell('y-pes', data.purchases.pessimistic.year1);
    setCell('y-base', data.purchases.base.year1);
    setCell('y-opt', data.purchases.optimistic.year1);
  }

  if (data.wishlists) {
    setCell('wl-pes', data.wishlists.pessimistic);
    setCell('wl-base', data.wishlists.base);
    setCell('wl-opt', data.wishlists.optimistic);
  }

  const sources = data.sources || [];
  const warnings = data.warnings || [];
  let inputCheck = 'Расчёт по введённым вишлистам.';
  if (warnings.some(w => w.code === 'MANUAL_VS_SOURCE')) {
    inputCheck = 'Введённые вишлисты сильно расходятся с дополнительной оценкой.';
  } else if (sources.length) {
    inputCheck = 'При сверке с дополнительной оценкой сильного расхождения не найдено.';
  }
  $('input-check').textContent = inputCheck;

  const warnEl = $('warnings');
  if (warnings.length) {
    warnEl.classList.remove('hidden');
    warnEl.innerHTML = warnings.map((w) => '<div class="warn-item">' + escapeHtml(w.message) + '</div>').join('');
  } else {
    warnEl.classList.add('hidden');
    warnEl.innerHTML = '';
  }

  renderSources(sources);
  $('config-info').textContent = 'Версия предварительной модели: ' + data.configVersion + '.';
}

function renderSources(sources) {
  const el = $('sources-list');
  if (!sources || !sources.length) {
    el.textContent = '';
    return;
  }
  el.innerHTML = sources.map((s) => {
    const label = s.id === 'followers' ? 'Подписчики' : 'Позиция в топе';
    return '<div class="source-item"><strong>' + label + '</strong>: ' + fmtInt(s.input) +
      ' → оценка вишлистов ' + fmtInt(s.low) + ' / ' + fmtInt(s.base) + ' / ' + fmtInt(s.high) +
      '</div>';
  }).join('');
}

function onClear() {
  forecastRequest++;
  FIELDS.forEach(id => $(id).value = '');
  $('status').textContent = '';
  $('status').className = 'status';
  $('results').classList.add('hidden');
}

function init() {
  $('calc-btn').addEventListener('click', onSubmit);
  $('clear-btn').addEventListener('click', onClear);
  FIELDS.forEach(id => {
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') onSubmit(); });
  });
}

init();
