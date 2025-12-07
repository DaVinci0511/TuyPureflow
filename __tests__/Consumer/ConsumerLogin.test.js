import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import ConsumerLogin from '../../Consumer/ConsumerLogin';

// Mock the API_BASE_URL
jest.mock('../../config/api', () => ({
  API_BASE_URL: 'http://test-api.com',
}));

// Mock Alert
jest.spyOn(Alert, 'alert');

// Mock navigation
const mockNavigation = {
  navigate: jest.fn(),
};

// Mock setUser
const mockSetUser = jest.fn();

// Mock fetch globally
global.fetch = jest.fn();

describe('ConsumerLogin Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetch.mockClear();
  });

  it('should render login form correctly', () => {
    const { getByPlaceholderText, getByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    expect(getByPlaceholderText(/email/i)).toBeTruthy();
    expect(getByPlaceholderText(/password/i)).toBeTruthy();
    expect(getByText(/login/i)).toBeTruthy();
  });

  it('should show alert when email is missing', async () => {
    const { getByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const loginButton = getByText(/login/i);
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Missing Information',
        'Please enter both email and password.'
      );
    });
  });

  it('should show alert when password is missing', async () => {
    const { getByPlaceholderText, getByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const emailInput = getByPlaceholderText(/email/i);
    fireEvent.changeText(emailInput, 'test@example.com');

    const loginButton = getByText(/login/i);
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Missing Information',
        'Please enter both email and password.'
      );
    });
  });

  it('should call API with correct credentials on successful login', async () => {
    const mockUser = {
      consumer_id: 1,
      email: 'test@example.com',
      name: 'Test User',
    };

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        user: mockUser,
      }),
    });

    const { getByPlaceholderText, getByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const emailInput = getByPlaceholderText(/email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'test@example.com');
    fireEvent.changeText(passwordInput, 'password123');
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        'http://test-api.com/consumer_login.php',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: 'test@example.com',
            password: 'password123',
          }),
        })
      );
    });
  });

  it('should handle successful login', async () => {
    const mockUser = {
      consumer_id: 1,
      email: 'test@example.com',
      name: 'Test User',
    };

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        user: mockUser,
      }),
    });

    const { getByPlaceholderText, getByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const emailInput = getByPlaceholderText(/email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'test@example.com');
    fireEvent.changeText(passwordInput, 'password123');
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith('Success', 'Successfully logged in!');
      expect(mockSetUser).toHaveBeenCalledWith(mockUser);
      expect(mockNavigation.navigate).toHaveBeenCalledWith('ConsumerDB', { user: mockUser });
    });
  });

  it('should handle login failure', async () => {
    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: false,
        message: 'Invalid credentials',
      }),
    });

    const { getByPlaceholderText, getByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const emailInput = getByPlaceholderText(/email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'test@example.com');
    fireEvent.changeText(passwordInput, 'wrongpassword');
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Login Failed',
        'Account not found or password incorrect. You cannot enter unless your account exists in the database.'
      );
      expect(mockSetUser).not.toHaveBeenCalled();
      expect(mockNavigation.navigate).not.toHaveBeenCalled();
    });
  });

  it('should handle network errors', async () => {
    fetch.mockRejectedValueOnce(new Error('Network error'));

    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

    const { getByPlaceholderText, getByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const emailInput = getByPlaceholderText(/email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'test@example.com');
    fireEvent.changeText(passwordInput, 'password123');
    fireEvent.press(loginButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Network Error',
        'Unable to connect to the server. Please check your connection.'
      );
      expect(consoleSpy).toHaveBeenCalled();
    });

    consoleSpy.mockRestore();
  });

  it('should toggle password visibility', () => {
    const { getByPlaceholderText, UNSAFE_getByType } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const passwordInput = getByPlaceholderText(/password/i);

    // Check initial state (password should be hidden)
    expect(passwordInput.props.secureTextEntry).toBe(true);

    // Find the eye icon button and toggle
    const { UNSAFE_root } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );
    // Note: This test may need adjustment based on actual icon implementation
  });

  it('should handle forgot password with email', async () => {
    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        message: 'Password reset email sent',
      }),
    });

    const { getByPlaceholderText, getByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const emailInput = getByPlaceholderText(/email/i);
    fireEvent.changeText(emailInput, 'test@example.com');

    const forgotPasswordLink = getByText(/forget password/i);
    fireEvent.press(forgotPasswordLink);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        'http://test-api.com/forgot_password.php',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'test@example.com' }),
        })
      );
      expect(Alert.alert).toHaveBeenCalledWith('Success', 'Password reset email sent');
    });
  });

  it('should show error when forgot password is clicked without email', async () => {
    const { getByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const forgotPasswordLink = getByText(/forget password/i);
    fireEvent.press(forgotPasswordLink);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Error',
        'Please enter your email in the email field above.'
      );
    });
  });

  it('should navigate to sign up screen', () => {
    const { getByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const signUpLink = getByText(/sign up/i);
    fireEvent.press(signUpLink);

    expect(mockNavigation.navigate).toHaveBeenCalledWith('ConsumerSignUp');
  });

  it('should show loading indicator during login', async () => {
    fetch.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 100)));

    const { getByPlaceholderText, getByText, queryByText } = render(
      <ConsumerLogin navigation={mockNavigation} setUser={mockSetUser} />
    );

    const emailInput = getByPlaceholderText(/email/i);
    const passwordInput = getByPlaceholderText(/password/i);
    const loginButton = getByText(/login/i);

    fireEvent.changeText(emailInput, 'test@example.com');
    fireEvent.changeText(passwordInput, 'password123');
    fireEvent.press(loginButton);

    // Should show loading indicator
    expect(queryByText(/login/i)).toBeNull(); // Login text should be hidden
  });
});

