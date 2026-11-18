import { apiRequest } from '../../../shared/lib/api.js';

export function fetchTraineeSearch({
  page = 1,
  perPage = 10,
  firstName = '',
  lastName = '',
  phone = '',
  nrc = '',
}) {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });

  if (firstName.trim()) {
    params.set('first_name', firstName.trim());
  }

  if (lastName.trim()) {
    params.set('last_name', lastName.trim());
  }

  if (phone.trim()) {
    params.set('phone', phone.trim());
  }

  if (nrc.trim()) {
    params.set('nrc', nrc.trim());
  }

  return apiRequest(`/admin/search?${params.toString()}`, {
    method: 'GET',
  });
}

export function fetchTraineeSearchDetails(participantId) {
  const params = new URLSearchParams({
    participant_id: String(participantId),
  });

  return apiRequest(`/admin/search/details?${params.toString()}`, {
    method: 'GET',
  });
}

export function fetchFacilityTrainees({
  page = 1,
  perPage = 10,
  provinceId = '',
  districtId = '',
  facilityId = '',
}) {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });

  if (provinceId) {
    params.set('province_id', provinceId);
  }

  if (districtId) {
    params.set('district_id', districtId);
  }

  if (facilityId) {
    params.set('facility_id', facilityId);
  }

  return apiRequest(`/admin/search/facility?${params.toString()}`, {
    method: 'GET',
  });
}
