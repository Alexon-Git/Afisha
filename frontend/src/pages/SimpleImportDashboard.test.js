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

const run = async () => {
  await renderPage();
  await act(async () => button('Загрузить новые мероприятия').click());
};
const submittedBody = () => JSON.parse(requests.find(request => request.url.endsWith('/create')).options.body);

test('date-only card is ready without time and is submitted without inventing one', async () => {
  await run();
  expect(container.textContent).toContain('Готово к добавлению: 1 из 1');
  expect(button('Добавить оставшиеся мероприятия').disabled).toBe(false);
  await act(async () => button('Добавить оставшиеся мероприятия').click());
  const submitted = submittedBody();
  expect(submitted.events[0].start_at).toBeNull();
  expect(submitted.events[0].event_date).toBe('2027-03-08');
  expect(container.textContent).toContain('Создано 1 мероприятий как черновики');
});

test('reviewed time is submitted as a Novosibirsk instant', async () => {
  await run();
  const time = container.querySelector('input[type="time"]');
  await act(async () => Simulate.change(time, { target: { value: '10:30' } }));
  await act(async () => button('Добавить оставшиеся мероприятия').click());
  expect(submittedBody().events[0].start_at).toBe('2027-03-08T10:30:00+07:00');
});

test('card without any date is blocked with a concrete reason', async () => {
  cards = [{ ...card, event_date: null, date_label: null }];
  await run();
  expect(container.textContent).toContain('Готово к добавлению: 0 из 1');
  expect(container.textContent).toContain('не найдена дата мероприятия');
  expect(button('Добавить оставшиеся мероприятия').disabled).toBe(true);
});

test('exact-time and date-only cards are both submitted', async () => {
  const exact = { ...card, source_url: 'https://infopro54.ru/events/course/',
    event_url: 'https://infopro54.ru/events/course/', start_at: '2027-03-08T10:00:00+07:00' };
  cards = [exact, card];
  createResponse = { created_count: 2, created_source_urls: [exact.event_url, card.event_url], skipped_count: 0 };
  await run();
  expect(container.textContent).toContain('Готово к добавлению: 2 из 2');
  await act(async () => button('Добавить оставшиеся мероприятия').click());
  const submitted = submittedBody();
  expect(submitted.events).toHaveLength(2);
  expect(submitted.events[0].start_at).toBe('2027-03-08T10:00:00+07:00');
});

test('unknown city is flagged for review but not blocked', async () => {
  cards = [{ ...card, city_status: 'unknown' }];
  await run();
  expect(container.textContent).toContain('Город не указан на источнике');
  expect(container.textContent).toContain('Готово к добавлению: 1 из 1');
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
