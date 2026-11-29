import axios from 'axios';
import { eventsApi, authApi, organizersApi } from './api';

jest.mock('axios', () => {
  const client = { get: jest.fn(), post: jest.fn(), patch: jest.fn(), interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } } };
  return { create: config => { if (config) client.defaults = config; return client; } };
});

test('admin client uses same-origin API and controlled editorial endpoints', () => {
  const client = axios.create();
  expect(client.defaults.baseURL).toBe('/api');
  authApi.login({ username: 'editor', password: 'test-only-value' });
  expect(client.post).toHaveBeenLastCalledWith('/auth/login', expect.any(String), expect.any(Object));
  authApi.me();
  expect(client.get).toHaveBeenLastCalledWith('/auth/me');
  eventsApi.verify(17);
  expect(client.post).toHaveBeenLastCalledWith('/admin/events/17/verify');
  eventsApi.changePublication(17, 'draft');
  expect(client.patch).toHaveBeenLastCalledWith('/admin/events/17/publication', { publication_status: 'draft' });
  eventsApi.changeStatus(17, 'cancelled');
  expect(client.patch).toHaveBeenLastCalledWith('/admin/events/17/status', { event_status: 'cancelled' });
});

test('editor reads use protected endpoints and public reads stay public', () => {
  const client = axios.create();
  eventsApi.getAdminAll(2, 50);
  expect(client.get).toHaveBeenLastCalledWith('/admin/events/', { params: { page: 2, limit: 50 } });
  eventsApi.getAdminById(17);
  expect(client.get).toHaveBeenLastCalledWith('/admin/events/17');
  eventsApi.getAll(1, 10);
  expect(client.get).toHaveBeenLastCalledWith('/events/', { params: { page: 1, limit: 10 } });
});

test('organizer picker uses the protected endpoint', () => {
  organizersApi.getAll();
  expect(axios.create().get).toHaveBeenLastCalledWith('/admin/organizers/');
});

test('staging sends JWT separately so browser Basic credentials remain available', () => {
  const previous = process.env.REACT_APP_STAGING_BASIC_GATE;
  process.env.REACT_APP_STAGING_BASIC_GATE = 'true';
  localStorage.setItem('access_token', 'test.jwt.value');
  jest.isolateModules(() => { require('./api'); });
  const client = axios.create();
  const interceptor = client.interceptors.request.use.mock.calls.at(-1)[0];
  const request = interceptor({ headers: {} });
  expect(request.headers).toEqual({ 'X-Afisha-Admin-Authorization': 'Bearer test.jwt.value' });
  expect(request.headers.Authorization).toBeUndefined();
  localStorage.removeItem('access_token');
  if (previous === undefined) delete process.env.REACT_APP_STAGING_BASIC_GATE;
  else process.env.REACT_APP_STAGING_BASIC_GATE = previous;
});

test('ordinary admin build continues to send Authorization Bearer', () => {
  const previous = process.env.REACT_APP_STAGING_BASIC_GATE;
  delete process.env.REACT_APP_STAGING_BASIC_GATE;
  localStorage.setItem('access_token', 'test.jwt.value');
  jest.isolateModules(() => { require('./api'); });
  const client = axios.create();
  const interceptor = client.interceptors.request.use.mock.calls.at(-1)[0];
  expect(interceptor({ headers: {} }).headers).toEqual({ Authorization: 'Bearer test.jwt.value' });
  localStorage.removeItem('access_token');
  if (previous !== undefined) process.env.REACT_APP_STAGING_BASIC_GATE = previous;
});
