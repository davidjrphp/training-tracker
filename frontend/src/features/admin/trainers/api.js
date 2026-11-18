import { apiRequest } from '../../../shared/lib/api.js';

export function fetchSiteTrainers({ page = 1, perPage = 10, search = '', status = '' }) {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });

  if (search.trim()) {
    params.set('search', search.trim());
  }

  if (status.trim()) {
    params.set('status', status.trim());
  }

  return apiRequest(`/admin/trainers?${params.toString()}`, {
    method: 'GET',
  });
}

export function updateSiteTrainerStatus(payload) {
  return apiRequest('/admin/trainers/status', {
    method: 'POST',
    body: payload,
  });
}

export function updateSiteTrainer(payload) {
  return apiRequest('/admin/trainers/update', {
    method: 'POST',
    body: payload,
  });
}
