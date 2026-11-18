import { apiRequest } from '../../../shared/lib/api.js';

export function fetchTrainingResults({
  resultType,
  page = 1,
  perPage = 10,
  search = '',
  outcome = '',
  provinceId = '',
  districtId = '',
  facilityId = '',
}) {
  const params = new URLSearchParams({
    result_type: resultType,
    page: String(page),
    per_page: String(perPage),
  });

  if (search.trim()) {
    params.set('search', search.trim());
  }

  if (outcome.trim()) {
    params.set('outcome', outcome.trim());
  }

  if (provinceId) {
    params.set('province_id', provinceId);
  }

  if (districtId) {
    params.set('district_id', districtId);
  }

  if (facilityId) {
    params.set('facility_id', facilityId);
  }

  return apiRequest(`/admin/training-results?${params.toString()}`, {
    method: 'GET',
  });
}

export function fetchTrainingResultDetails(attemptId) {
  const params = new URLSearchParams({
    attempt_id: String(attemptId),
  });

  return apiRequest(`/admin/training-results/details?${params.toString()}`, {
    method: 'GET',
  });
}

export function fetchTrainingCompletion({
  page = 1,
  perPage = 10,
  search = '',
  provinceId = '',
  districtId = '',
  facilityId = '',
}) {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });

  if (search.trim()) {
    params.set('search', search.trim());
  }

  if (provinceId) {
    params.set('province_id', provinceId);
  }

  if (districtId) {
    params.set('district_id', districtId);
  }

  if (facilityId) {
    params.set('facility_id', facilityId);
  }

  return apiRequest(`/admin/training-completion?${params.toString()}`, {
    method: 'GET',
  });
}

export function fetchTrainingCompletionDetails(visitId) {
  const params = new URLSearchParams({
    visit_id: String(visitId),
  });

  return apiRequest(`/admin/training-completion/details?${params.toString()}`, {
    method: 'GET',
  });
}
