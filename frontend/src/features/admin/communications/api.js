import { apiRequest } from '../../../shared/lib/api.js';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export function fetchStakeholderEngagements({ page = 1, perPage = 10 } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });

  return apiRequest(`/admin/communications/stakeholder-engagements?${params.toString()}`, {
    method: 'GET',
  });
}

export function createStakeholderEngagement(payload) {
  return apiRequest('/admin/communications/stakeholder-engagements', {
    method: 'POST',
    body: payload,
  });
}

export function fetchStakeholderEngagementDetails(engagementId) {
  const params = new URLSearchParams({
    engagement_id: String(engagementId),
  });

  return apiRequest(`/admin/communications/stakeholder-engagements/details?${params.toString()}`, {
    method: 'GET',
  });
}

export function buildStakeholderAttachmentUrl(attachmentId, disposition = 'attachment') {
  const params = new URLSearchParams({
    attachment_id: String(attachmentId),
    disposition,
  });

  return `${API_BASE_URL}/admin/communications/stakeholder-engagements/attachments/file?${params.toString()}`;
}
