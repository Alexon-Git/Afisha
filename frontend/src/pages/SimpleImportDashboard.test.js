import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import SimpleImportDashboard from './SimpleImportDashboard';

jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn() }));

let container, root;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  global.fetch = jest.fn().mockImplementation(url => Promise.resolve({
    ok: true,
    json: async () => url.endsWith('/sources')
      ? [{ name: 'One', url: 'https://one.test' }, { name: 'Two', url: 'https://two.test' }]
      : { count: 0, events: [] },
  }));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  jest.restoreAllMocks();
});

const fetchBody = () => JSON.parse(global.fetch.mock.calls.find(([url]) => url.endsWith('/fetch'))[1].body);

test('all sources are selected initially; first click leaves one and later clicks add more', async () => {
  await act(async () => root.render(<SimpleImportDashboard />));
  const source = url => [...container.querySelectorAll('button[aria-pressed]')].find(button => button.textContent.includes(url));
  const load = () => [...container.querySelectorAll('button')].find(button => button.textContent.includes('Загрузить новые мероприятия'));
  expect(source('https://one.test').getAttribute('aria-pressed')).toBe('true');
  expect(source('https://two.test').getAttribute('aria-pressed')).toBe('true');
  await act(async () => source('https://one.test').click());
  expect(source('https://two.test').getAttribute('aria-pressed')).toBe('false');
  await act(async () => load().click());
  expect(fetchBody()).toEqual({ source_urls: ['https://one.test'] });
  await act(async () => source('https://two.test').click());
  expect(source('https://two.test').getAttribute('aria-pressed')).toBe('true');
});
