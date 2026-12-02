import { auth } from '../firebase';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const WAKE_MAX_MS = 60000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const UNREACHABLE =
  'Cannot reach the server. It may still be waking up (free hosting sleeps when idle), so wait a minute and try again. ' +
  'If it keeps happening, check the backend URL and its CORS setting.';

// Free hosting (such as Render) sleeps when idle, and the first request can take up to about a minute.
// Polls /health until the backend answers, or gives up after WAKE_MAX_MS.
async function waitForServer() {
  const start = Date.now();
  let delay = 2000;
  while (Date.now() - start < WAKE_MAX_MS) {
    try {
      const res = await fetch(`${BASE_URL}/health`, { cache: 'no-store' });
      if (res.ok) return true;
    } catch {
      // not reachable yet
    }
    await sleep(delay);
    delay = Math.min(Math.round(delay * 1.5), 8000);
  }
  return false;
}

// Starts waking the backend as soon as the app opens, so it is usually ready by the first click.
export function wakeServer() {
  fetch(`${BASE_URL}/health`, { cache: 'no-store' }).catch(() => {});
}

// Sends the signed-in user's Firebase ID token so the Express API can verify identity and role.
async function request(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const user = auth.currentUser;
  if (user) headers.Authorization = `Bearer ${await user.getIdToken()}`;

  const send = () =>
    fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }).catch(() => null); // null = network failure (asleep, offline or blocked)

  let res = await send();

  if (!res || [502, 503, 504].includes(res.status)) {
    // Probably a sleeping server: wait for it to wake up.
    const awake = await waitForServer();
    if (!awake) throw new Error(UNREACHABLE);
    // Only repeat reads automatically. Writes (orders, edits) are never re-sent, to avoid duplicates.
    if (method !== 'GET') throw new Error('The server was asleep and is now awake. Please try again.');
    res = await send();
    if (!res) throw new Error(UNREACHABLE);
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const booksApi = {
  list: (params = '') => request(`/books${params}`),
  get: (id) => request(`/books/${id}`),
  create: (data) => request('/books', { method: 'POST', body: data }),
  update: (id, data) => request(`/books/${id}`, { method: 'PUT', body: data }),
  remove: (id) => request(`/books/${id}`, { method: 'DELETE' }),
};

export const categoriesApi = {
  list: () => request('/categories'),
  create: (data) => request('/categories', { method: 'POST', body: data }),
  update: (id, data) => request(`/categories/${id}`, { method: 'PUT', body: data }),
  remove: (id) => request(`/categories/${id}`, { method: 'DELETE' }),
};

export const ordersApi = {
  create: (data) => request('/orders', { method: 'POST', body: data }),
  mine: () => request('/orders'),
  all: () => request('/orders/admin/all'),
  cancel: (id) => request(`/orders/${id}/cancel`, { method: 'POST' }),
  setStatus: (id, status) => request(`/orders/${id}/status`, { method: 'PATCH', body: { status } }),
  remove: (id) => request(`/orders/${id}`, { method: 'DELETE' }),
};

export const usersApi = {
  list: () => request('/users'),
  setRole: (uid, role) => request(`/users/${uid}/role`, { method: 'PATCH', body: { role } }),
  remove: (uid) => request(`/users/${uid}`, { method: 'DELETE' }),
};

// Warm the backend up as soon as this module loads (it is imported when the app starts).
if (typeof window !== 'undefined') wakeServer();