import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import DistributorLoginScreen from '../../DistributorLogin/DistributorLoginScreen';

// Mock dependencies
jest.mock('../../config/api', () => ({
  API_BASE_URL: 'http://test-api.com',
}));

jest.spyOn(Alert, 'alert');

const mockNavigation = {
  navigate: jest.fn(),
  replace: jest.fn(),
  goBack: jest.fn(),
};

global.fetch = jest.fn();

describe('DistributorLoginScreen Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetch.mockClear();
  });

  it('should render login form correctly', () => {
    const { getByPlaceholderText, getByText } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    expect(getByPlaceholderText(/username or email/i)).toBeTruthy();
    expect(getByPlaceholderText(/password/i)).toBeTruthy();
    expect(getByText(/login/i)).toBeTruthy();
  });

  it('should handle successful login', async () => {
    const mockDistributor = {
      distributor_id: 1,
      business_name: 'Test Shop',
      email: 'distributor@example.com',
    };

    fetch.mockResolvedValueOnce({
      ok: true,
      text: async () => JSON.stringify({
        success: true,
        distributor: mockDistributor,
      }),
    });

    const { getByPlaceholderText, getByText } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    const emailInput = getByPlaceholderText(/username or email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'distributor@example.com');
    fireEvent.changeText(passwordInput, 'password123');
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        'http://test-api.com/distributor_login.php',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            email_or_phone: 'distributor@example.com',
            email: 'distributor@example.com',
            phone: 'distributor@example.com',
            username: 'distributor@example.com',
            password: 'password123',
          }),
        })
      );
    });

    await waitFor(() => {
      expect(mockNavigation.replace).toHaveBeenCalledWith('DistributorDB', {
        distributor: mockDistributor,
      });
    });
  });

  it('should handle login failure', async () => {
    fetch.mockResolvedValueOnce({
      ok: true,
      text: async () => JSON.stringify({
        success: false,
        message: 'Invalid credentials',
      }),
    });

    const { getByPlaceholderText, getByText } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    const emailInput = getByPlaceholderText(/username or email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'wrong@example.com');
    fireEvent.changeText(passwordInput, 'wrongpassword');
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Login Error',
        'Invalid credentials'
      );
    });
  });

  it('should handle network errors', async () => {
    fetch.mockRejectedValueOnce(new Error('Network error'));

    const { getByPlaceholderText, getByText } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    const emailInput = getByPlaceholderText(/username or email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'test@example.com');
    fireEvent.changeText(passwordInput, 'password123');
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Login Error',
        'Network error'
      );
    });
  });

  it('should handle timeout errors', async () => {
    const abortController = { abort: jest.fn() };
    global.AbortController = jest.fn(() => abortController);

    fetch.mockImplementation(() => new Promise((resolve, reject) => {
      setTimeout(() => {
        const error = new Error('Aborted');
        error.name = 'AbortError';
        reject(error);
      }, 100);
    }));

    const { getByPlaceholderText, getByText } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    const emailInput = getByPlaceholderText(/username or email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'test@example.com');
    fireEvent.changeText(passwordInput, 'password123');
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Login Error',
        'Request timed out. Please check your connection or server.'
      );
    }, { timeout: 200 });
  });

  it('should handle invalid JSON response', async () => {
    fetch.mockResolvedValueOnce({
      ok: true,
      text: async () => 'Invalid JSON response',
    });

    const { getByPlaceholderText, getByText } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    const emailInput = getByPlaceholderText(/username or email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'test@example.com');
    fireEvent.changeText(passwordInput, 'password123');
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalled();
    });
  });

  it('should toggle password visibility', () => {
    const { getByPlaceholderText } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    const passwordInput = getByPlaceholderText(/password/i);
    expect(passwordInput.props.secureTextEntry).toBe(true);

    // Find and press the eye icon
    // Note: This would need to find the actual icon button
  });

  it('should navigate to signup screen', () => {
    const { getByText } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    const signUpLink = getByText(/sign up/i);
    fireEvent.press(signUpLink);

    expect(mockNavigation.navigate).toHaveBeenCalledWith('DistributorSignup');
  });

  it('should handle back button press', () => {
    const { UNSAFE_getByType } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    // Find back button and press
    // This would need to find the actual back button component
  });

  it('should show loading state during login', async () => {
    fetch.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 100)));

    const { getByPlaceholderText, getByText } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    const emailInput = getByPlaceholderText(/username or email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'test@example.com');
    fireEvent.changeText(passwordInput, 'password123');
    fireEvent.press(loginButton);

    // Should show "Logging in..." text
    await waitFor(() => {
      expect(getByText(/logging in/i)).toBeTruthy();
    });
  });

  it('should prevent multiple simultaneous login attempts', async () => {
    fetch.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 200)));

    const { getByPlaceholderText, getByText } = render(
      <DistributorLoginScreen navigation={mockNavigation} />
    );

    const emailInput = getByPlaceholderText(/username or email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'test@example.com');
    fireEvent.changeText(passwordInput, 'password123');

    // Press login button multiple times
    fireEvent.press(loginButton);
    fireEvent.press(loginButton);
    fireEvent.press(loginButton);

    await waitFor(() => {
      // Should only call fetch once
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });
});

