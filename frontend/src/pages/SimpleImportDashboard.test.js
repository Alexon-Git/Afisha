import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import SimpleImportDashboard from './SimpleImportDashboard';

const card = {
  source_name: 'Экспо Афиша', source_url: 'https://expoafisha.ru/events/forum/',
  event_url: 'https://organizer.example/forum', title: 'Деловой форум',
  description: null, start_at: null, end_at: null, location: null,
  organizer_name: null, category: null, price: null, image_url: null,
  date_label: '2027-03-08 — время проверить у организатора', event_date: '2027-03-08',
};

let container;
let root;
let requests;
let cards;
let sources;
let createResponse;
const button = label => Array.from(container.querySelectorAll('button'))
  .find(node => node.textContent.includes(label));
const renderPage = () => act(async () => root.render(<MemoryRouter><SimpleImportDashboard /></MemoryRouter>));

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  requests = [];
  cards = [card];
  sources = [{ name: 'Экспо Афиша', url: 'https://expoafisha.ru' }];
  createResponse = { created_count: 1, created_source_urls: [card.event_url], skipped_count: 0 };
  global.fetch = jest.fn(async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith('/sources')) return { ok: true, json: async () => sources };
    if (url.endsWith('/fetch')) return { ok: true, json: async () => ({ count: cards.length, events: cards }) };
    if (url.endsWith('/create')) return { ok: true, json: async () => createResponse };
    throw new Error(`Unexpected request: ${url}`);
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete global.fetch;
});

const fetchBody = () => JSON.parse(requests.find(request => request.url.endsWith('/fetch')).options.body);

test('all sources are selected initially; first click leaves one and later clicks add more', async () => {
  sources = [{ name: 'One', url: 'https://one.test' }, { name: 'Two', url: 'https://two.test' }];
  cards = [];
  await renderPage();
  const source = url => [...container.querySelectorAll('button[aria-pressed]')].find(node => node.textContent.includes(url));
  expect(source('https://one.test').getAttribute('aria-pressed')).toBe('true');
  expect(source('https://two.test').getAttribute('aria-pressed')).toBe('true');
  await act(async () => source('https://one.test').click());
  expect(source('https://two.test').getAttribute('aria-pressed')).toBe('false');
  await act(async () => button('Загрузить новые мероприятия').click());
  expect(fetchBody()).toEqual({ source_urls: ['https://one.test'] });
  await act(async () => source('https://two.test').click());
  expect(source('https://two.test').getAttribute('aria-pressed')).toBe('true');
});

test('requires reviewed time and submits Novosibirsk instant for a date-only card', async () => {
  await renderPage();
  await act(async () => button('Загрузить новые мероприятия').click());
  expect(container.textContent).toContain('Готово к добавлению: 0 из 1');
  expect(button('Добавить оставшиеся мероприятия').disabled).toBe(true);

  const time = container.querySelector('input[type="time"]');
  await act(async () => Simulate.change(time, { target: { value: '10:30' } }));
  expect(container.textContent).toContain('Готово к добавлению: 1 из 1');
  await act(async () => button('Добавить оставшиеся мероприятия').click());
  const submitted = JSON.parse(requests.find(request => request.url.endsWith('/create')).options.body);
  expect(submitted.events).toHaveLength(1);
  expect(submitted.events[0].start_at).toBe('2027-03-08T10:30:00+07:00');
  expect(container.textContent).toContain('Создано 1 мероприятий как черновики');
});

test('submits only ready events and leaves a date-only card for review', async () => {
  const ready = { ...card, source_url: 'https://infopro54.ru/events/course/',
    event_url: 'https://infopro54.ru/events/course/', start_at: '2027-03-08T10:00:00+07:00' };
  cards = [ready, card];
  createResponse = { created_count: 1, created_source_urls: [ready.event_url], skipped_count: 0 };
  await renderPage();
  await act(async () => button('Загрузить новые мероприятия').click());
  expect(container.textContent).toContain('Готово к добавлению: 1 из 2');
  await act(async () => button('Добавить оставшиеся мероприятия').click());
  const submitted = JSON.parse(requests.find(request => request.url.endsWith('/create')).options.body);
  expect(submitted.events).toHaveLength(1);
  expect(submitted.events[0].event_url).toBe(ready.event_url);
  expect(container.textContent).toContain('Готово к добавлению: 0 из 1');
});

test('shows the reason for each skipped card and keeps the card in the list', async () => {
  const ready = { ...card, source_url: 'https://wize.example/e/1', event_url: 'https://wize.example/e/1',
    title: 'Бизнес-завтрак', start_at: '2026-12-08T10:00:00' };
  cards = [ready];
  createResponse = { created_count: 0, created_source_urls: [], skipped_count: 1, skipped: [{
    index: 0, title: 'Бизнес-завтрак', source_url: ready.source_url, event_url: ready.event_url,
    code: 'start_at_no_timezone', reason: 'У времени начала нет часового пояса' }] };
  await renderPage();
  await act(async () => button('Загрузить новые мероприятия').click());
  await act(async () => button('Добавить оставшиеся мероприятия').click());
  const alert = container.querySelector('[role="alert"]');
  expect(alert.textContent).toContain('Не добавлено мероприятий: 1');
  expect(alert.textContent).toContain('Бизнес-завтрак');
  expect(alert.textContent).toContain('У времени начала нет часового пояса');
  expect(container.textContent).toContain('Готово к добавлению: 1 из 1');
});
