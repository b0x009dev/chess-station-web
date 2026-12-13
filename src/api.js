const base = `${import.meta.env.BASE_URL}api/v1/games`;
const unavailable = 'Сервер недоступен. Попробуйте ещё раз.';
const errorCodes = ['VALIDATION_ERROR', 'GAME_NOT_FOUND', 'NOT_FOUND', 'PAYLOAD_TOO_LARGE', 'TOO_MANY_REQUESTS', 'INTERNAL_ERROR'];

async function request(path, { method = 'GET', body, timeout = 15000, signal } = {}) {
  const deadline = AbortSignal.timeout(timeout);
  let response;
  try {
    response = await fetch(base + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
  } catch {
    throw new Error(unavailable);
  }

  if (response.status === 204) {
    return;
  }
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== 'object') {
    throw new Error(unavailable);
  }
  if (!response.ok) {
    if (typeof data.code !== 'string' || typeof data.message !== 'string') {
      throw new Error(unavailable);
    }
    if (!errorCodes.includes(data.code)) {
      throw new Error('Операция не выполнена. Попробуйте ещё раз.');
    }
    const details = Array.isArray(data.details) ? data.details : [];
    const dateError = details.find(({ field }) => field === 'Date');
    if (dateError) {
      const error = new Error(dateError.message);
      error.field = 'Date';
      throw error;
    }
    const messages = details.map(({ field, message }) => `${field} – ${message}`);
    throw new Error([data.message, ...messages].join('\n'));
  }
  return data;
}

export function listGames(filters, page = 1, limit = 20, signal) {
  const query = new URLSearchParams({ ...filters, page, limit });
  return request(`?${query}`, { timeout: 30000, signal });
}

export async function listSuggestions(field, q, signal) {
  const query = new URLSearchParams({ field, q });
  const { items } = await request(`/suggestions?${query}`, { timeout: 5000, signal });
  return items;
}

export function getGame(id, signal) {
  return request(`/${id}`, { signal });
}

export function saveGame(id, pgn) {
  const creating = id === null;
  return request(creating ? '' : `/${id}`, { method: creating ? 'POST' : 'PUT', body: { pgn } });
}

export function deleteGame(id) {
  return request(`/${id}`, { method: 'DELETE' });
}
