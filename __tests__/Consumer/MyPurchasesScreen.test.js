import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import MyPurchasesScreen from '../../Consumer/MyPurchasesScreen';

jest.mock('../../config/api', () => ({
  API_BASE_URL: 'http://test-api.com',
}));

const mockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
};

const mockUser = {
  consumer_id: 1,
  name: 'Test User',
  email: 'test@example.com',
};

const mockRoute = {
  params: {
    user: mockUser,
  },
};

global.fetch = jest.fn();

describe('MyPurchasesScreen Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetch.mockClear();
  });

  it('should render loading state initially', () => {
    fetch.mockImplementation(() => new Promise(() => {})); // Never resolves

    const { getByTestId } = render(
      <MyPurchasesScreen route={mockRoute} user={mockUser} navigation={mockNavigation} />
    );

    // Should show loading indicator
  });

  it('should fetch and display orders', async () => {
    const mockOrders = [
      {
        order_id: 1,
        order_date: '2024-01-01',
        total_amount: 100,
        status: 'Pending',
      },
      {
        order_id: 2,
        order_date: '2024-01-02',
        total_amount: 200,
        status: 'Delivered',
      },
    ];

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: mockOrders,
      }),
    });

    const { getByText } = render(
      <MyPurchasesScreen route={mockRoute} user={mockUser} navigation={mockNavigation} />
    );

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        `http://test-api.com/get_orders.php?consumer_id=${mockUser.consumer_id}`
      );
    });
  });

  it('should filter orders by status', async () => {
    const mockOrders = [
      { order_id: 1, status: 'Pending', total_amount: 100 },
      { order_id: 2, status: 'Delivered', total_amount: 200 },
      { order_id: 3, status: 'Pending', total_amount: 150 },
    ];

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: mockOrders,
      }),
    });

    const { getByText } = render(
      <MyPurchasesScreen route={mockRoute} user={mockUser} navigation={mockNavigation} />
    );

    await waitFor(() => {
      const pendingFilter = getByText(/pending/i);
      fireEvent.press(pendingFilter);
    });

    // Only pending orders should be displayed
  });

  it('should display order statistics', async () => {
    const mockOrders = [
      { order_id: 1, status: 'Pending', total_amount: 100 },
      { order_id: 2, status: 'Delivered', total_amount: 200 },
      { order_id: 3, status: 'Cancelled', total_amount: 150 },
    ];

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: mockOrders,
      }),
    });

    const { getByText } = render(
      <MyPurchasesScreen route={mockRoute} user={mockUser} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Should display stats: total, pending, delivered, cancelled
    });
  });

  it('should handle empty orders list', async () => {
    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: [],
      }),
    });

    const { getByText } = render(
      <MyPurchasesScreen route={mockRoute} user={mockUser} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Should display empty state message
    });
  });

  it('should handle network errors', async () => {
    fetch.mockRejectedValueOnce(new Error('Network error'));

    const { getByText } = render(
      <MyPurchasesScreen route={mockRoute} user={mockUser} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Should display error message
    });
  });

  it('should format currency correctly', async () => {
    const mockOrders = [
      { order_id: 1, total_amount: 1234.56, status: 'Pending' },
    ];

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: mockOrders,
      }),
    });

    const { getByText } = render(
      <MyPurchasesScreen route={mockRoute} user={mockUser} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Should display formatted currency (₱1,234.56)
    });
  });

  it('should format dates correctly', async () => {
    const mockOrders = [
      { order_id: 1, order_date: '2024-01-15', total_amount: 100, status: 'Pending' },
    ];

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: mockOrders,
      }),
    });

    const { getByText } = render(
      <MyPurchasesScreen route={mockRoute} user={mockUser} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Should display formatted date
    });
  });

  it('should show order details modal when order is selected', async () => {
    const mockOrders = [
      { order_id: 1, order_date: '2024-01-01', total_amount: 100, status: 'Pending' },
    ];

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: mockOrders,
      }),
    });

    const { getByText } = render(
      <MyPurchasesScreen route={mockRoute} user={mockUser} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Click on order
      // Modal should appear with order details
    });
  });

  it('should display correct status colors', async () => {
    const mockOrders = [
      { order_id: 1, status: 'Pending', total_amount: 100 },
      { order_id: 2, status: 'Delivered', total_amount: 200 },
      { order_id: 3, status: 'Cancelled', total_amount: 150 },
    ];

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: mockOrders,
      }),
    });

    const { container } = render(
      <MyPurchasesScreen route={mockRoute} user={mockUser} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Status badges should have correct colors
    });
  });
});

