import { apiRequest } from '../../../shared/lib/api.js';

function buildListParams({ page, perPage, search, status }) {
  const params = new URLSearchParams();
  params.set('page', String(page ?? 1));
  params.set('per_page', String(perPage ?? 10));

  if (search) {
    params.set('search', search);
  }

  if (status) {
    params.set('status', status);
  }

  return params.toString();
}

export function fetchSupervisors(filters) {
  return apiRequest(`/admin/supervisors?${buildListParams(filters)}`, {
    method: 'GET',
  });
}

export function createSupervisor(payload) {
  return apiRequest('/admin/supervisors/create', {
    method: 'POST',
    body: payload,
  });
}

export function updateSupervisor(payload) {
  return apiRequest('/admin/supervisors/update', {
    method: 'POST',
    body: payload,
  });
}

export function deleteSupervisor(payload) {
  return apiRequest('/admin/supervisors/delete', {
    method: 'POST',
    body: payload,
  });
}

export function fetchItos(filters) {
  return apiRequest(`/admin/itos?${buildListParams(filters)}`, {
    method: 'GET',
  });
}

export function createIto(payload) {
  return apiRequest('/admin/itos/create', {
    method: 'POST',
    body: payload,
  });
}

export function updateIto(payload) {
  return apiRequest('/admin/itos/update', {
    method: 'POST',
    body: payload,
  });
}

export function deleteIto(payload) {
  return apiRequest('/admin/itos/delete', {
    method: 'POST',
    body: payload,
  });
}
