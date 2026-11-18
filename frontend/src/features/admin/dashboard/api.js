import { apiRequest } from '../../../shared/lib/api.js';

export function fetchDashboardStats({
  tab,
  provinceId = '',
  districtId = '',
  facilityId = '',
  deploymentPhaseId = '',
  startDate = '',
  endDate = '',
}) {
  const params = new URLSearchParams({
    tab,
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

  if (deploymentPhaseId) {
    params.set('deployment_phase_id', deploymentPhaseId);
  }

  if (startDate) {
    params.set('start_date', startDate);
  }

  if (endDate) {
    params.set('end_date', endDate);
  }

  return apiRequest(`/admin/dashboard-stats?${params.toString()}`, {
    method: 'GET',
  });
}
