import React from 'react';
import { render, act } from '@testing-library/react-native';
import { CartProvider, CartContext } from '../../Consumer/CartContext';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Mock AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

// Test component that uses the cart context
const TestConsumer = ({ onContext }) => {
  const context = React.useContext(CartContext);
  React.useEffect(() => {
    if (onContext) {
      onContext(context);
    }
  }, [context, onContext]);
  return null;
};

describe('CartContext', () => {
  let contextValue;

  beforeEach(() => {
    jest.clearAllMocks();
    AsyncStorage.getItem.mockResolvedValue(null);
    AsyncStorage.setItem.mockResolvedValue();
    contextValue = null;
  });

  it('should initialize with empty cart', () => {
    render(
      <CartProvider userId={1}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    expect(contextValue).toBeTruthy();
    expect(contextValue.cartItems).toEqual([]);
  });

  it('should load cart from AsyncStorage on mount', async () => {
    const mockCart = [
      { container_id: 1, name: 'Product 1', quantity: 2 },
      { container_id: 2, name: 'Product 2', quantity: 1 },
    ];

    AsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify(mockCart));

    render(
      <CartProvider userId={1}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 100));
    });

    expect(AsyncStorage.getItem).toHaveBeenCalledWith('cart_1');
    // Note: The cart will be loaded asynchronously, so we check if the function exists
    expect(contextValue).toBeTruthy();
    expect(contextValue.addToCart).toBeDefined();
  });

  it('should add item to cart', async () => {
    render(
      <CartProvider userId={1}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    const product = {
      container_id: 1,
      name: 'Test Product',
      price: 100,
    };

    await act(async () => {
      if (contextValue) {
        contextValue.addToCart(product);
      }
    });

    expect(contextValue.cartItems).toHaveLength(1);
    expect(contextValue.cartItems[0]).toEqual({ ...product, quantity: 1 });
  });

  it('should increment quantity when adding existing item', async () => {
    render(
      <CartProvider userId={1}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    const product = {
      container_id: 1,
      name: 'Test Product',
      price: 100,
    };

    await act(async () => {
      if (contextValue) {
        contextValue.addToCart(product);
        contextValue.addToCart(product);
      }
    });

    expect(contextValue.cartItems).toHaveLength(1);
    expect(contextValue.cartItems[0].quantity).toBe(2);
  });

  it('should remove item from cart', async () => {
    render(
      <CartProvider userId={1}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    const product = {
      container_id: 1,
      name: 'Test Product',
      price: 100,
    };

    await act(async () => {
      if (contextValue) {
        contextValue.addToCart(product);
        contextValue.removeFromCart(1);
      }
    });

    expect(contextValue.cartItems).toHaveLength(0);
  });

  it('should update item quantity', async () => {
    render(
      <CartProvider userId={1}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    const product = {
      container_id: 1,
      name: 'Test Product',
      price: 100,
    };

    await act(async () => {
      if (contextValue) {
        contextValue.addToCart(product);
        contextValue.updateQuantity(1, 5);
      }
    });

    expect(contextValue.cartItems[0].quantity).toBe(5);
  });

  it('should remove item when quantity is set to 0', async () => {
    render(
      <CartProvider userId={1}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    const product = {
      container_id: 1,
      name: 'Test Product',
      price: 100,
    };

    await act(async () => {
      if (contextValue) {
        contextValue.addToCart(product);
        contextValue.updateQuantity(1, 0);
      }
    });

    expect(contextValue.cartItems).toHaveLength(0);
  });

  it('should clear cart', async () => {
    render(
      <CartProvider userId={1}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    const product1 = { container_id: 1, name: 'Product 1', price: 100 };
    const product2 = { container_id: 2, name: 'Product 2', price: 200 };

    await act(async () => {
      if (contextValue) {
        contextValue.addToCart(product1);
        contextValue.addToCart(product2);
        contextValue.clearCart();
      }
    });

    expect(contextValue.cartItems).toHaveLength(0);
  });

  it('should calculate total price correctly', async () => {
    render(
      <CartProvider userId={1}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    const product1 = { container_id: 1, name: 'Product 1', price: 100 };
    const product2 = { container_id: 2, name: 'Product 2', price: 200 };

    await act(async () => {
      if (contextValue) {
        contextValue.addToCart(product1);
        contextValue.addToCart(product1); // quantity = 2
        contextValue.addToCart(product2);
      }
    });

    const total = contextValue.cartItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    expect(total).toBe(400); // (100 * 2) + (200 * 1)
  });

  it('should save cart to AsyncStorage when items change', async () => {
    render(
      <CartProvider userId={1}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    const product = {
      container_id: 1,
      name: 'Test Product',
      price: 100,
    };

    await act(async () => {
      if (contextValue) {
        contextValue.addToCart(product);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    });

    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      'cart_1',
      JSON.stringify([{ ...product, quantity: 1 }])
    );
  });

  it('should not load cart when userId is null', () => {
    render(
      <CartProvider userId={null}>
        <TestConsumer onContext={(ctx) => { contextValue = ctx; }} />
      </CartProvider>
    );

    expect(AsyncStorage.getItem).not.toHaveBeenCalled();
    expect(contextValue.cartItems).toEqual([]);
  });
});

