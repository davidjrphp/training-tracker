import { apiRequest } from '../../../shared/lib/api.js';

function buildListParams({ page, perPage, search, status, provinceId, districtId }) {
  const params = new URLSearchParams();
  params.set('page', String(page ?? 1));
  params.set('per_page', String(perPage ?? 10));

  if (search) {
    params.set('search', search);
  }

  if (status) {
    params.set('status', status);
  }

  if (provinceId) {
    params.set('province_id', String(provinceId));
  }

  if (districtId) {
    params.set('district_id', String(districtId));
  }

  return params.toString();
}

export function fetchFacilities(filters) {
  return apiRequest(`/admin/system/facilities?${buildListParams(filters)}`, {
    method: 'GET',
  });
}

export function createFacility(payload) {
  return apiRequest('/admin/system/facilities/create', {
    method: 'POST',
    body: payload,
  });
}

export function updateFacility(payload) {
  return apiRequest('/admin/system/facilities/update', {
    method: 'POST',
    body: payload,
  });
}

export function fetchSystemLookups() {
  return apiRequest('/admin/system/lookups', {
    method: 'GET',
  });
}

export function fetchAuditLogs({
  page = 1,
  perPage = 10,
  search = '',
  action = '',
  entityType = '',
} = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('per_page', String(perPage));

  if (search) {
    params.set('search', search);
  }

  if (action) {
    params.set('action', action);
  }

  if (entityType) {
    params.set('entity_type', entityType);
  }

  return apiRequest(`/admin/system/audit-logs?${params.toString()}`, {
    method: 'GET',
  });
}

export function createDeploymentPhase(payload) {
  return apiRequest('/admin/system/deployment-phases/create', {
    method: 'POST',
    body: payload,
  });
}

export function updateDeploymentPhase(payload) {
  return apiRequest('/admin/system/deployment-phases/update', {
    method: 'POST',
    body: payload,
  });
}

export function createProvincialTarget(payload) {
  return apiRequest('/admin/system/provincial-targets/create', {
    method: 'POST',
    body: payload,
  });
}
