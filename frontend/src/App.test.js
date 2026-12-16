import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import App from './App';
import { authApi, categoriesApi, eventsApi, organizersApi, placementRequestsApi } from './services/api';

jest.mock('./services/api', () => ({
  authApi: { login: jest.fn(), me: jest.fn() },
  categoriesApi: { getAll: jest.fn() },
  eventsApi: { getAdminAll: jest.fn(), getAdminById: jest.fn() },
  organizersApi: { getAll: jest.fn(), create: jest.fn(), update: jest.fn() },
  placementRequestsApi: { list: jest.fn(), updateStatus: jest.fn() },
  PLACEMENT_REQUESTS_UPDATED_EVENT: 'afisha:placement-requests-updated',
}));
jest.mock('react-hot-toast', () => ({ __esModule: true, default: { error: jest.fn(), success: jest.fn() }, Toaster: () => null }));
let root, container;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  jest.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  authApi.me.mockResolvedValue({ data: { username: 'editor', is_admin: true } });
  authApi.login.mockResolvedValue({ data: { access_token: 'test-token' } });
  organizersApi.getAll.mockResolvedValue({ data: [] });
  categoriesApi.getAll.mockResolvedValue({ data: [] });
  eventsApi.getAdminAll.mockResolvedValue({ data: { items: [], total_items: 0, total_pages: 0 } });
  eventsApi.getAdminById.mockResolvedValue({ data: { id: 1, title: 'Event', datetime: '2026-11-23T11:00:00Z', location: 'NSK', publication_status: 'draft', event_status: 'scheduled' } });
  placementRequestsApi.list.mockResolvedValue({ data: { items: [], total_items: 0, new_count: 0 } });
  placementRequestsApi.updateStatus.mockResolvedValue({ data: {} });
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

test('direct admin route redirects unauthorized visitor within basename', async () => {
  window.history.replaceState(null, '', '/admin');
  await act(async () => root.render(<App />));
  expect(window.location.pathname).toBe('/admin/login');
  expect(container.querySelector('form')).not.toBeNull();
  expect(container.textContent).not.toMatch(/admin123|Тестовые данные/);
});

test('direct login, login success and logout use /admin routes', async () => {
  window.history.replaceState(null, '', '/admin/login');
  await act(async () => root.render(<App />));
  const username = container.querySelector('input[name="username"]');
  const password = container.querySelector('input[name="password"]');
  await act(async () => {
    username.value = 'editor'; Simulate.change(username);
    password.value = 'test-only-password'; Simulate.change(password);
    Simulate.submit(container.querySelector('form'));
  });
  expect(authApi.login).toHaveBeenCalledWith({ username: 'editor', password: 'test-only-password' });
  expect(window.location.pathname).toBe('/admin/events');
  expect(container.textContent).toContain('Админ-панель');
  const logout = [...container.querySelectorAll('button')].find(button => button.textContent === 'Выйти');
  await act(async () => Simulate.click(logout));
  expect(window.location.pathname).toBe('/admin/login');
  expect(localStorage.getItem('access_token')).toBeNull();
});

test('authenticated admin can open the test placement-request inbox', async () => {
  localStorage.setItem('access_token', 'test-token');
  window.history.replaceState(null, '', '/admin/placement-requests');
  placementRequestsApi.list.mockResolvedValue({ data: { items: [{
    id: 1, request_type: 'event', contact_name: 'Тестовый пользователь',
    contact_email: 'demo@example.com', organization: null,
    contact_phone: '+7 999 000-00-00',
    message: 'Тестовая заявка на размещение мероприятия.', status: 'new',
    created_at: '2026-11-30T10:00:00Z',
  }], total_items: 1 } });
  await act(async () => root.render(<App />));
  expect(authApi.me).toHaveBeenCalled();
  expect(placementRequestsApi.list).toHaveBeenCalled();
  expect(container.textContent).toContain('Заявки на размещение');
  expect(container.textContent).toContain('demo@example.com');
});


test('sidebar shows a red counter for new placement requests', async () => {
  localStorage.setItem('access_token', 'test-token');
  window.history.replaceState(null, '', '/admin/events');
  placementRequestsApi.list.mockResolvedValue({ data: { items: [], total_items: 3, new_count: 3 } });
  await act(async () => root.render(<App />));
  const badge = container.querySelector('[data-testid="placement-requests-badge"]');
  expect(badge).not.toBeNull();
  expect(badge.textContent).toBe('3');
});

test('sidebar hides the counter when there are no new placement requests', async () => {
  localStorage.setItem('access_token', 'test-token');
  window.history.replaceState(null, '', '/admin/events');
  placementRequestsApi.list.mockResolvedValue({ data: { items: [], total_items: 3, new_count: 0 } });
  await act(async () => root.render(<App />));
  expect(container.querySelector('[data-testid="placement-requests-badge"]')).toBeNull();
});

test('opening placement requests highlights new items, then marks them reviewed and clears the badge', async () => {
  jest.useFakeTimers();
  try {
    localStorage.setItem('access_token', 'test-token');
    window.history.replaceState(null, '', '/admin/placement-requests');
    const item = { id: 1, request_type: 'event', contact_name: 'Иван', contact_email: 'demo@example.com',
      organization: null, message: 'Коротко', status: 'new', created_at: '2026-11-30T10:00:00Z' };
    placementRequestsApi.list.mockResolvedValue({ data: { items: [item], total_items: 1, new_count: 1 } });
    placementRequestsApi.updateStatus.mockResolvedValue({ data: { ...item, status: 'reviewed' } });
    await act(async () => { await root.render(<App />); });
    const row = container.querySelector('li[data-status="new"]');
    expect(row).not.toBeNull();
    expect(row.className).toContain('bg-red-50');
    expect(placementRequestsApi.updateStatus).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(placementRequestsApi.updateStatus).toHaveBeenCalledWith(1, 'reviewed');
    expect(container.querySelector('li[data-status="new"]')).toBeNull();
    expect(container.querySelector('li[data-status="reviewed"]').className).not.toContain('bg-red-50');
  } finally {
    jest.useRealTimers();
  }
});
