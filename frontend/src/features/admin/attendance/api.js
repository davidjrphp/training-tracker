import { apiRequest } from '../../../shared/lib/api.js';

export function fetchAttendance({
  page = 1,
  perPage = 10,
  search = '',
  status = '',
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

  if (status.trim()) {
    params.set('status', status.trim());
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

  return apiRequest(`/admin/attendance?${params.toString()}`, {
    method: 'GET',
  });
}
