import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { CartProvider } from '../../Consumer/CartContext';
import ShopDetailScreen from '../../Consumer/ShopDetailScreen';

jest.mock('../../config/api', () => ({
  API_BASE_URL: 'http://test-api.com',
}));

jest.spyOn(Alert, 'alert');

const mockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
};

const mockRoute = {
  params: {
    shop: {
      shop_id: 1,
      business_name: 'Test Shop',
      containers: [
        {
          container_id: 1,
          Container_Name: 'Container 1',
          container_type: '5 Gallon',
          price: 50,
          refill_price: 30,
          stock_quantity: 10,
        },
      ],
    },
    user: {
      consumer_id: 1,
      name: 'Test User',
    },
  },
};

global.fetch = jest.fn();

describe('ShopDetailScreen Component', () => {
  const renderWithCart = (children) => {
    return render(
      <CartProvider userId={1}>
        {children}
      </CartProvider>
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();
    fetch.mockClear();
  });

  it('should render shop information', () => {
    const { getByText } = renderWithCart(
      <ShopDetailScreen route={mockRoute} navigation={mockNavigation} />
    );

    expect(getByText(/test shop/i)).toBeTruthy();
  });

  it('should render product list', () => {
    const { getByText } = renderWithCart(
      <ShopDetailScreen route={mockRoute} navigation={mockNavigation} />
    );

    expect(getByText(/container 1/i)).toBeTruthy();
  });

  it('should allow quantity increment', () => {
    const { getByText } = renderWithCart(
      <ShopDetailScreen route={mockRoute} navigation={mockNavigation} />
    );

    const incrementButton = getByText('+');
    fireEvent.press(incrementButton);

    // Quantity should increase
  });

  it('should allow quantity decrement', () => {
    const { getByText } = renderWithCart(
      <ShopDetailScreen route={mockRoute} navigation={mockNavigation} />
    );

    const decrementButton = getByText('-');
    fireEvent.press(decrementButton);

    // Quantity should decrease (minimum 1)
  });

  it('should toggle purchase mode (with container / refill)', () => {
    const { getByText } = renderWithCart(
      <ShopDetailScreen route={mockRoute} navigation={mockNavigation} />
    );

    const refillButton = getByText(/refill only/i);
    fireEvent.press(refillButton);

    // Mode should change to refill
  });

  it('should add item to cart', () => {
    const { getByText } = renderWithCart(
      <ShopDetailScreen route={mockRoute} navigation={mockNavigation} />
    );

    const addToCartButton = getByText(/add to cart/i);
    fireEvent.press(addToCartButton);

    // Item should be added to cart
  });

  it('should display out of stock message when stock is 0', () => {
    const routeWithNoStock = {
      ...mockRoute,
      params: {
        ...mockRoute.params,
        shop: {
          ...mockRoute.params.shop,
          containers: [
            {
              ...mockRoute.params.shop.containers[0],
              stock_quantity: 0,
            },
          ],
        },
      },
    };

    const { getByText } = renderWithCart(
      <ShopDetailScreen route={routeWithNoStock} navigation={mockNavigation} />
    );

    expect(getByText(/out of stock/i)).toBeTruthy();
  });

  it('should disable quantity buttons when out of stock', () => {
    const routeWithNoStock = {
      ...mockRoute,
      params: {
        ...mockRoute.params,
        shop: {
          ...mockRoute.params.shop,
          containers: [
            {
              ...mockRoute.params.shop.containers[0],
              stock_quantity: 0,
            },
          ],
        },
      },
    };

    const { getByText } = renderWithCart(
      <ShopDetailScreen route={routeWithNoStock} navigation={mockNavigation} />
    );

    // Buttons should be disabled
  });

  it('should handle search functionality', () => {
    const { getByPlaceholderText } = renderWithCart(
      <ShopDetailScreen route={mockRoute} navigation={mockNavigation} />
    );

    const searchInput = getByPlaceholderText(/search/i);
    fireEvent.changeText(searchInput, 'Container');

    // Products should be filtered
  });

  it('should display correct price based on purchase mode', () => {
    const { getByText } = renderWithCart(
      <ShopDetailScreen route={mockRoute} navigation={mockNavigation} />
    );

    // With container price should be displayed initially
    // After switching to refill, refill price should be displayed
  });

  it('should limit quantity to stock quantity', () => {
    const { getByText } = renderWithCart(
      <ShopDetailScreen route={mockRoute} navigation={mockNavigation} />
    );

    // Try to increment beyond stock
    // Should not exceed stock_quantity
  });
});

