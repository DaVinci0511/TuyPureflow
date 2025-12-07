import React, { createContext, useState, useEffect, useCallback } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '../config/api';

export const CartContext = createContext();

export const CartProvider = ({ children, userId }) => {
  const [cartItems, setCartItems] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  // Helper function to sync cart to backend
  const syncCartToBackend = useCallback(async (items, consumerId) => {
    if (!consumerId || !items || items.length === 0) return;
    
    try {
      // Clear existing cart first, then add all items
      await fetch(`${API_BASE_URL}/cart.php`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ consumer_id: consumerId })
      });

      // Add each item to backend
      for (const item of items) {
        await fetch(`${API_BASE_URL}/cart.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            consumer_id: consumerId,
            container_id: item.container_id,
            shop_id: item.shop_id,
            quantity: item.quantity,
            price: item.price,
            purchase_type: item.purchaseType || item.purchase_type,
            shop_name: item.shopName || item.shop_name
          })
        });
      }
    } catch (error) {
      console.log('Error syncing cart to backend:', error);
    }
  }, []);

  // Load cart from backend when userId changes
  useEffect(() => {
    const loadCart = async () => {
      if (!userId) {
        setCartItems([]);
        return;
      }

      setIsLoading(true);
      try {
        // Try to load from backend first
        const response = await fetch(`${API_BASE_URL}/cart.php?consumer_id=${userId}`);
        const result = await response.json();
        
        if (result.success && result.cartItems) {
          setCartItems(result.cartItems);
          // Also save to AsyncStorage as backup
          await AsyncStorage.setItem(`cart_${userId}`, JSON.stringify(result.cartItems));
        } else {
          // Fallback to AsyncStorage if backend fails
          const storedCart = await AsyncStorage.getItem(`cart_${userId}`);
          if (storedCart) {
            const parsedCart = JSON.parse(storedCart);
            setCartItems(parsedCart);
            // Sync to backend if we have local data
            syncCartToBackend(parsedCart, userId);
          } else {
            setCartItems([]);
          }
        }
      } catch (error) {
        console.log('Error loading cart from backend, using local storage:', error);
        // Fallback to AsyncStorage
        const storedCart = await AsyncStorage.getItem(`cart_${userId}`);
        if (storedCart) {
          setCartItems(JSON.parse(storedCart));
        } else {
          setCartItems([]);
        }
      } finally {
        setIsLoading(false);
      }
    };
    loadCart();
  }, [userId, syncCartToBackend]);

  // Save to AsyncStorage whenever cart changes (as backup)
  useEffect(() => {
    if (userId) {
      AsyncStorage.setItem(`cart_${userId}`, JSON.stringify(cartItems));
    }
  }, [cartItems, userId]);

  const addToCart = async (product) => {
    if (!userId) {
      console.log('Cannot add to cart: userId is missing');
      return;
    }

    // Optimistically update local state
    setCartItems(prevItems => {
      const existingItem = prevItems.find(item => item.container_id === product.container_id);
      if (existingItem) {
        return prevItems.map(item =>
          item.container_id === product.container_id
            ? { ...item, quantity: item.quantity + (product.quantity || 1) }
            : item
        );
      }
      return [...prevItems, { ...product, quantity: product.quantity || 1 }];
    });

    // Sync to backend
    try {
      const response = await fetch(`${API_BASE_URL}/cart.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id: userId,
          container_id: product.container_id,
          shop_id: product.shop_id,
          quantity: product.quantity || 1,
          price: product.price,
          purchase_type: product.purchaseType || product.purchase_type,
          shop_name: product.shopName || product.shop_name
        })
      });
      const result = await response.json();
      if (!result.success) {
        console.log('Failed to sync cart to backend:', result.error);
      }
    } catch (error) {
      console.log('Error syncing cart to backend:', error);
    }
  };

  const removeFromCart = async (productId) => {
    if (!userId) return;

    // Show confirmation prompt before removing item
    Alert.alert(
      'Remove Item',
      'Are you sure you want to remove this item from your cart?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            // User cancelled, do nothing
          }
        },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            // User confirmed, proceed with removal
    // Optimistically update local state
    setCartItems(prevItems => prevItems.filter(item => item.container_id !== productId));

    // Sync to backend
    try {
      const response = await fetch(`${API_BASE_URL}/cart.php`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id: userId,
          container_id: productId
        })
      });
      const result = await response.json();
      if (!result.success) {
        console.log('Failed to remove item from backend:', result.error);
      }
    } catch (error) {
      console.log('Error removing item from backend:', error);
    }
          }
        }
      ]
    );
  };

  const updateQuantity = async (productId, newQuantity) => {
    if (!userId) return;

    if (newQuantity <= 0) {
      removeFromCart(productId);
    } else {
      // Optimistically update local state
      setCartItems(prevItems =>
        prevItems.map(item =>
          item.container_id === productId ? { ...item, quantity: newQuantity } : item
        )
      );

      // Sync to backend
      try {
        const response = await fetch(`${API_BASE_URL}/cart.php`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            consumer_id: userId,
            container_id: productId,
            quantity: newQuantity
          })
        });
        const result = await response.json();
        if (!result.success) {
          console.log('Failed to update quantity in backend:', result.error);
        }
      } catch (error) {
        console.log('Error updating quantity in backend:', error);
      }
    }
  };
  
  const clearCart = async () => {
    if (!userId) return;

    // Show confirmation prompt before clearing cart
    Alert.alert(
      'Clear Cart',
      'Are you sure you want to remove all items from your cart?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            // User cancelled, do nothing
          }
        },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            // User confirmed, proceed with clearing cart
    // Optimistically update local state
    setCartItems([]);

    // Sync to backend
    try {
      const response = await fetch(`${API_BASE_URL}/cart.php`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id: userId
        })
      });
      const result = await response.json();
      if (!result.success) {
        console.log('Failed to clear cart in backend:', result.error);
      }
    } catch (error) {
      console.log('Error clearing cart in backend:', error);
    }
          }
        }
      ]
    );
  };

  return (
    <CartContext.Provider value={{ cartItems, addToCart, removeFromCart, updateQuantity, clearCart, isLoading }}>
      {children}
    </CartContext.Provider>
  );
}; 