import { apiRequest } from '../../shared/lib/api.js';

export function login(payload) {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: payload,
  });
}

export function forgotPassword(payload) {
  return apiRequest('/auth/forgot-password', {
    method: 'POST',
    body: payload,
  });
}

export function resetPassword(payload) {
  return apiRequest('/auth/reset-password', {
    method: 'POST',
    body: payload,
  });
}

export function register(payload) {
  return apiRequest('/auth/register', {
    method: 'POST',
    body: payload,
  });
}

export function registrationLookups() {
  return apiRequest('/lookups/registration', {
    method: 'GET',
  });
}

export function districtLookups(provinceId) {
  return apiRequest(`/lookups/districts?province_id=${provinceId}`, {
    method: 'GET',
  });
}

export function facilityLookups(districtId) {
  return apiRequest(`/lookups/facilities?district_id=${districtId}`, {
    method: 'GET',
  });
}
