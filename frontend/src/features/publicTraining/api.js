import { apiRequest } from '../../shared/lib/api.js';

export function publicTrainingLookups() {
  return apiRequest('/public-training/lookups', {
    method: 'GET',
  });
}

export function publicTrainingRegister(payload) {
  return apiRequest('/public-training/register', {
    method: 'POST',
    body: payload,
  });
}

export function publicTrainingRegistration(reference) {
  return apiRequest(`/public-training/registration?reference=${encodeURIComponent(reference)}`, {
    method: 'GET',
  });
}

export function publicTrainingAssessment(reference, step) {
  return apiRequest(
    `/public-training/assessment?reference=${encodeURIComponent(reference)}&step=${encodeURIComponent(step)}`,
    { method: 'GET' }
  );
}

export function submitPublicTrainingAssessment(payload) {
  return apiRequest('/public-training/assessment', {
    method: 'POST',
    body: payload,
  });
}

export function publicTrainingOjt(reference) {
  return apiRequest(
    `/public-training/assessment?reference=${encodeURIComponent(reference)}&step=ojt`,
    { method: 'GET' }
  );
}

export function savePublicTrainingOjtSection(payload) {
  return apiRequest('/public-training/assessment', {
    method: 'POST',
    body: {
      ...payload,
      step: 'ojt',
      action: 'save_section',
    },
  });
}

export function submitPublicTrainingOjt(payload) {
  return apiRequest('/public-training/assessment', {
    method: 'POST',
    body: {
      ...payload,
      step: 'ojt',
      action: 'submit',
    },
  });
}

export function publicTrainingScore(reference, step) {
  return apiRequest(
    `/public-training/score?reference=${encodeURIComponent(reference)}&step=${encodeURIComponent(step)}`,
    { method: 'GET' }
  );
}

export function submitPublicTrainingValidation(payload) {
  return apiRequest('/public-training/validation', {
    method: 'POST',
    body: payload,
  });
}

export function publicTrainingValidation(reference) {
  return apiRequest(`/public-training/validation?reference=${encodeURIComponent(reference)}`, {
    method: 'GET',
  });
}
