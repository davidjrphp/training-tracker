const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export class ApiError extends Error {
  constructor(message, status, errors = {}, data = null) {
    super(message);
    this.status = status;
    this.errors = errors || {};
    this.data = data;
  }
}

export function buildQuery(params = {}) {
  const query = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }

    query.set(key, String(value));
  });

  const text = query.toString();

  return text ? `?${text}` : '';
}

export async function apiRequest(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = {
    Accept: 'application/json',
    ...(isFormData || options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };

  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      credentials: 'include',
      ...options,
      headers,
      body: isFormData ? options.body : options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (networkError) {
    throw new ApiError('You appear to be offline. Check your connection and try again.', 0, { network: 'offline' });
  }

  const payload = await response.json().catch(() => ({
    success: false,
    message: 'The server returned an unexpected response.',
  }));

  if (!response.ok || payload.success === false) {
    throw new ApiError(payload.message || 'Request failed.', response.status, payload.errors || {}, payload.data || null);
  }

  return payload;
}

export const api = {
  get: (path, params) => apiRequest(`${path}${buildQuery(params)}`, { method: 'GET' }),
  post: (path, body) => apiRequest(path, { method: 'POST', body: body ?? {} }),
};

/**
 * Downloads a CSV export (staff session cookie is sent along) and saves it with the
 * filename suggested by the server.
 */
export async function downloadExport(path, params = {}) {
  const response = await fetch(`${API_BASE_URL}${path}${buildQuery(params)}`, { credentials: 'include' });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new ApiError(payload.message || 'The export could not be generated.', response.status);
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match ? match[1] : 'export.csv';
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
