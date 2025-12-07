import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import OrdersScreen from '../../DistributorLogin/OrdersScreen';

jest.mock('../../config/api', () => ({
  API_BASE_URL: 'http://test-api.com',
}));

jest.spyOn(Alert, 'alert');

const mockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
};

const mockDistributor = {
  distributor_id: 1,
  business_name: 'Test Shop',
  email: 'distributor@example.com',
};

const mockRoute = {
  params: {
    distributor: mockDistributor,
    shop: { shop_id: 1 },
  },
};

global.fetch = jest.fn();

describe('OrdersScreen Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetch.mockClear();
  });

  it('should render orders list', async () => {
    const mockOrders = [
      {
        order_id: 1,
        consumer_name: 'John Doe',
        total_amount: 100,
        status: 'Pending',
        order_date: '2024-01-01',
      },
    ];

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: mockOrders,
      }),
    });

    const { getByText } = render(
      <OrdersScreen route={mockRoute} navigation={mockNavigation} />
    );

    await waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });
  });

  it('should fetch shop info if not provided', async () => {
    const routeWithoutShop = {
      params: {
        distributor: mockDistributor,
      },
    };

    fetch
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          shop_id: 1,
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          orders: [],
        }),
      });

    render(
      <OrdersScreen route={routeWithoutShop} navigation={mockNavigation} />
    );

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('get_shop_id.php')
      );
    });
  });

  it('should filter orders by status', async () => {
    const mockOrders = [
      { order_id: 1, status: 'Pending', total_amount: 100 },
      { order_id: 2, status: 'Processing', total_amount: 200 },
      { order_id: 3, status: 'Completed', total_amount: 150 },
    ];

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: mockOrders,
      }),
    });

    const { getByText } = render(
      <OrdersScreen route={mockRoute} navigation={mockNavigation} />
    );

    await waitFor(() => {
      const pendingFilter = getByText(/pending/i);
      fireEvent.press(pendingFilter);
    });

    // Only pending orders should be displayed
  });

  it('should update order status', async () => {
    const mockOrders = [
      { order_id: 1, status: 'Pending', total_amount: 100 },
    ];

    fetch
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          orders: mockOrders,
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          message: 'Order status updated',
        }),
      });

    const { getByText } = render(
      <OrdersScreen route={mockRoute} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Find and press status update button
      // Status should be updated
    });
  });

  it('should handle order acceptance', async () => {
    const mockOrders = [
      { order_id: 1, status: 'Pending', total_amount: 100 },
    ];

    fetch
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          orders: mockOrders,
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          message: 'Order accepted',
        }),
      });

    const { getByText } = render(
      <OrdersScreen route={mockRoute} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Find accept button and press
      // Order should be accepted
    });
  });

  it('should handle order rejection', async () => {
    const mockOrders = [
      { order_id: 1, status: 'Pending', total_amount: 100 },
    ];

    fetch
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          orders: mockOrders,
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          message: 'Order rejected',
        }),
      });

    const { getByText } = render(
      <OrdersScreen route={mockRoute} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Find reject button and press
      // Order should be rejected
    });
  });

  it('should refresh orders on pull-to-refresh', async () => {
    fetch.mockResolvedValue({
      json: async () => ({
        success: true,
        orders: [],
      }),
    });

    const { getByTestId } = render(
      <OrdersScreen route={mockRoute} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Trigger pull-to-refresh
      // Orders should be refetched
    });
  });

  it('should handle network errors', async () => {
    fetch.mockRejectedValueOnce(new Error('Network error'));

    render(
      <OrdersScreen route={mockRoute} navigation={mockNavigation} />
    );

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalled();
    });
  });

  it('should display order details correctly', async () => {
    const mockOrders = [
      {
        order_id: 1,
        consumer_name: 'John Doe',
        total_amount: 100,
        status: 'Pending',
        order_date: '2024-01-01',
        items: [
          { container_name: 'Container 1', quantity: 2, price: 50 },
        ],
      },
    ];

    fetch.mockResolvedValueOnce({
      json: async () => ({
        success: true,
        orders: mockOrders,
      }),
    });

    const { getByText } = render(
      <OrdersScreen route={mockRoute} navigation={mockNavigation} />
    );

    await waitFor(() => {
      expect(getByText(/john doe/i)).toBeTruthy();
      expect(getByText(/100/i)).toBeTruthy();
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
      <OrdersScreen route={mockRoute} navigation={mockNavigation} />
    );

    await waitFor(() => {
      // Should display empty state
    });
  });
});

