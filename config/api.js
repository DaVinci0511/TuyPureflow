// Central API configuration for the app
// Update this single value to point all requests to your backend

export const API_BASE_URL = 'https://tuypureflow.com/pureflowBackend/';

export function buildApiUrl(path) {
  if (!path) return API_BASE_URL;
  if (path.startsWith('/')) return `${API_BASE_URL}${path}`;
  return `${API_BASE_URL}/${path}`;
}


