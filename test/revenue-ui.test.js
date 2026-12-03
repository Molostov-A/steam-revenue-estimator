'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function readPublic(file) {
  return fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8');
}

function element(classes = '') {
  const names = new Set(classes.split(/\s+/));
  let value = '';
  return {
    get value() { return value; },
    set value(next) { value = String(next); },
    classList: {
      add: name => names.add(name),
      remove: name => names.delete(name),
      toggle: (name, enabled) => enabled ? names.add(name) : names.delete(name),
      contains: name => names.has(name),
    },
    validity: { badInput: false },
    addEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    scrollIntoView() {},
    replaceChildren() {},
    append() {},
    focus() {},
  };
}

function calculator(fetch) {
  const elements = new Map(
    Array.from(readPublic('index.html').matchAll(/<[^<>]+\bid="([^"]+)"[^<>]*>/g), ([tag, id]) => [
      id, element(tag.match(/\bclass="([^"]+)"/)?.[1]),
    ]),
  );
  const get = id => elements.get(id);
  const browser = vm.createContext({
    window: {},
    document: { getElementById: get, createElement: () => element() },
    fetch, URL, AbortSignal,
  });
  for (const file of ['api-config.js', 'revenue.js', 'app.js']) vm.runInContext(readPublic(file), browser);
  return { get, run: source => vm.runInContext(source, browser) };
}

function steamResponse(fields) {
  return { ok: true, json: async () => ({ ok: true, ...fields }) };
}

test('смена игры сбрасывает отсутствующие поля и не берёт ручные переопределения', async () => {
  const responses = [
    steamResponse({
      name: 'Первая',
      reviews: { total: 500 },
      price: { currency: 'USD', initial: 1999 },
      releaseDate: 'January 2, 2021',
    }),
    steamResponse({ name: 'Вторая', reviews: null, price: null, releaseDate: 'Coming soon' }),
  ];
  const requests = [];
  const { get, run } = calculator(async url => {
    requests.push(url);
    return responses.shift();
  });
  get('gross').value = '1';
  get('url-input').value = '123';
  await run('fetchApp()');
  assert.equal(get('results').classList.contains('hidden'), false);
  assert.match(get('res-mid-owners').textContent, /Владельцев/);
  assert.notEqual(get('res-mid').textContent, '$1');

  get('url-input').value = '456';
  await run('fetchApp()');
  assert.deepEqual(requests, ['/api/app?appid=123', '/api/app?appid=456']);
  assert.equal(get('results').classList.contains('hidden'), true);
  assert.match(get('url-status').textContent, /число отзывов.*цену.*год/);
  run('completeManually()');
  for (const field of ['reviews', 'price', 'year', 'gross']) assert.equal(get(field).value, '');
});

test('последняя запрошенная игра показывается при ответах в обратном порядке', async () => {
  const respond = [];
  const { get, run } = calculator(url => new Promise(resolve => respond.push(resolve)));
  get('url-input').value = '123';
  const first = run('fetchApp()');
  get('url-input').value = '456';
  const last = run('fetchApp()');
  respond[1](steamResponse({ name: 'Вторая', reviews: { total: 12 } }));
  await last;
  respond[0](steamResponse({ name: 'Первая', reviews: { total: 34 } }));
  await first;
  run('completeManually()');
  assert.equal(get('reviews').value, '12');
});

test('ссылка Bleb даёт расчёт по 16 отзывам и отображает цену с центами', async () => {
  const { get, run } = calculator(async () => steamResponse({
    name: 'Bleb',
    reviews: { total: 16 },
    price: { currency: 'USD', initial: 499 },
    releaseDate: 'May 27, 2025',
  }));
  get('url-input').value = 'https://store.steampowered.com/app/3081760/Bleb/';
  await run('fetchApp()');
  assert.equal(get('url-status').textContent, 'Данные загружены.');
  assert.equal(get('results').classList.contains('hidden'), false);
  assert.match(get('formula-text').textContent, /отзывы\s+= 16/);
  assert.match(get('formula-text').textContent, /цена\s+= \$4,99/);
  assert.match(get('steps-text').textContent, /× \$4,99 ×/);
});
