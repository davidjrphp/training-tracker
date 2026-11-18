import { apiRequest } from '../../shared/lib/api.js';

export function updateProfile(payload) {
  return apiRequest('/auth/profile', {
    method: 'POST',
    body: payload,
  });
}
