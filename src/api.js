const base = `${import.meta.env.BASE_URL}api/v1/games`;
const unavailable = 'Could not reach the server. Try again.';
const errorMessages = new Map([
  ['VALIDATION_ERROR', 'Check the values you entered and try again.'],
  ['GAME_NOT_FOUND', 'Game not found.'],
  ['NOT_FOUND', 'The requested resource was not found.'],
  ['PAYLOAD_TOO_LARGE', 'The PGN is too large to upload.'],
  ['TOO_MANY_REQUESTS', 'Too many requests. Wait a moment and try again.'],
  ['INTERNAL_ERROR', 'Something went wrong on the server. Try again.'],
]);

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
    if (typeof data.code !== 'string') {
      throw new Error(unavailable);
    }
    if (data.code === 'VALIDATION_ERROR' && Array.isArray(data.details) && data.details.some((detail) => detail?.field === 'Date')) {
      const error = new Error('Enter a valid game date in YYYY.MM.DD format.');
      error.field = 'Date';
      throw error;
    }
    throw new Error(errorMessages.get(data.code) ?? 'The request could not be completed. Try again.');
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
