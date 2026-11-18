import { apiRequest } from '../../../shared/lib/api.js';

export function fetchDeploymentLookups(provinceId = '') {
  const params = new URLSearchParams();

  if (provinceId) {
    params.set('province_id', provinceId);
  }

  const query = params.toString();

  return apiRequest(`/admin/deployments/lookups${query ? `?${query}` : ''}`, {
    method: 'GET',
  });
}

export function createDeployment(payload) {
  return apiRequest('/admin/deployments', {
    method: 'POST',
    body: payload,
  });
}

export function fetchDeployments({
  page = 1,
  perPage = 10,
  search = '',
  status = '',
  provinceId = '',
  districtId = '',
  facilityId = '',
} = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('per_page', String(perPage));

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

  if (facilityId) {
    params.set('facility_id', String(facilityId));
  }

  return apiRequest(`/admin/deployments?${params.toString()}`, {
    method: 'GET',
  });
}

export function updateDeployment(payload) {
  return apiRequest('/admin/deployments/update', {
    method: 'POST',
    body: payload,
  });
}
