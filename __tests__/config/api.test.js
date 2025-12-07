import { API_BASE_URL, buildApiUrl } from '../../config/api';

describe('API Configuration', () => {
  describe('API_BASE_URL', () => {
    it('should have a valid base URL', () => {
      expect(API_BASE_URL).toBeDefined();
      expect(typeof API_BASE_URL).toBe('string');
      expect(API_BASE_URL.length).toBeGreaterThan(0);
    });

    it('should be a valid URL format', () => {
      expect(API_BASE_URL).toMatch(/^https?:\/\//);
    });
  });

  describe('buildApiUrl', () => {
    it('should return base URL when path is not provided', () => {
      const result = buildApiUrl();
      expect(result).toBe(API_BASE_URL);
    });

    it('should return base URL when path is null', () => {
      const result = buildApiUrl(null);
      expect(result).toBe(API_BASE_URL);
    });

    it('should return base URL when path is empty string', () => {
      const result = buildApiUrl('');
      expect(result).toBe(API_BASE_URL);
    });

    it('should append path with leading slash correctly', () => {
      const path = '/consumer_login.php';
      const result = buildApiUrl(path);
      expect(result).toBe(`${API_BASE_URL}${path}`);
    });

    it('should append path without leading slash correctly', () => {
      const path = 'consumer_login.php';
      const result = buildApiUrl(path);
      expect(result).toBe(`${API_BASE_URL}/${path}`);
    });

    it('should handle multiple path segments', () => {
      const path = '/api/v1/users';
      const result = buildApiUrl(path);
      expect(result).toBe(`${API_BASE_URL}${path}`);
    });

    it('should handle query parameters in path', () => {
      const path = '/get_shops.php?shop_id=123';
      const result = buildApiUrl(path);
      expect(result).toBe(`${API_BASE_URL}${path}`);
    });

    it('should handle special characters in path', () => {
      const path = '/api/test-endpoint_123';
      const result = buildApiUrl(path);
      expect(result).toBe(`${API_BASE_URL}${path}`);
    });
  });
});

