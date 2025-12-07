import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Dimensions, ScrollView } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker, Polyline, UrlTile, PROVIDER_DEFAULT } from 'react-native-maps';
// Using react-native-maps with OSM tiles for compatibility
import { FontAwesome5 } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';
import ProfileHeader from './components/ProfileHeader';

const { width, height } = Dimensions.get('window');

export default function TrackOrderScreen({ route, navigation }) {
  const mapRef = useRef(null);
  const consumer_id = route?.params?.user?.consumer_id || route?.params?.consumer_id;
  // REMOVED: userLocation state - we only use the order's delivery address, never consumer's default address
  const [riderLocation, setRiderLocation] = useState(null);
  const [orderDetails, setOrderDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tracking, setTracking] = useState(false);
  const [routeCoordinates, setRouteCoordinates] = useState([]);
  const [routeInfo, setRouteInfo] = useState(null);
  const [shopLocation, setShopLocation] = useState(null);
  const [orderModifications, setOrderModifications] = useState([]);
  const [showModifyOrder, setShowModifyOrder] = useState(false);
  const [riderUpdateInterval, setRiderUpdateInterval] = useState(null);
  const [allOrders, setAllOrders] = useState([]);
  const [showOrderList, setShowOrderList] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [riderNotice, setRiderNotice] = useState('');
  const [lastMapRefresh, setLastMapRefresh] = useState(0);
  const [riderInfo, setRiderInfo] = useState(null); // { rider_id, rider_name, rider_phone }
  const [riderLastUpdate, setRiderLastUpdate] = useState(null); // ISO string
  const [riderIsFresh, setRiderIsFresh] = useState(false);
  const [deliveryAddressLocation, setDeliveryAddressLocation] = useState(null); // Delivery address coordinates - should be FIXED
  const [fixedDeliveryAddress, setFixedDeliveryAddress] = useState(null); // Fixed delivery address that never changes

  // Rapid-click protection
  const isMountedRef = useRef(true);
  const refreshLockRef = useRef(false);
  const fetchLockRef = useRef(false);
  const lastRefreshTimeRef = useRef(0);

  useEffect(() => {
    if (!consumer_id) {
      Alert.alert('Error', 'User session not found. Please log in again.');
      navigation.goBack();
      return;
    }
    
    // CRITICAL: Clear all location states on mount to prevent any consumer default address from showing
    // We will ONLY set locations from order data, never from consumer profile or default address
    setDeliveryAddressLocation(null);
    setFixedDeliveryAddress(null);
    setShopLocation(null);
    setRiderLocation(null);
    
    // Don't initialize GPS location - we only use the order's delivery address
    // initializeLocation(); // REMOVED - we only use delivery address from order
    testDatabaseConnection();
    fetchAllOrders(); // Ensure orders are fetched on load
    
    // Cleanup tracking and status polling intervals on unmount
    return () => {
      stopRiderTracking();
      stopStatusPolling();
    };
  }, [consumer_id]);

  const testDatabaseConnection = async () => {
    try {
      console.log('Testing database connection...');
      const response = await fetch(`${API_BASE_URL}/debug_database.php?consumer_id=${consumer_id}`);
      
      // Check if response is OK
      if (!response.ok) {
        const text = await response.text();
        console.error('Database test failed - HTTP error:', response.status, text);
        // Try to proceed anyway - might be a temporary issue
        fetchActiveOrder();
        return;
      }
      
      // Check content type
      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        const text = await response.text();
        console.error('Database test failed - Invalid content type:', contentType, text.substring(0, 200));
        // Try to proceed anyway
        fetchActiveOrder();
        return;
      }
      
      const data = await response.json();
      console.log('Database test result:', data);
      
      if (data.success) {
        fetchActiveOrder();
      } else {
        console.warn('Database test warning:', data.message);
        // Still try to fetch order even if test shows warning
        fetchActiveOrder();
      }
    } catch (error) {
      console.error('Database test error:', error);
      // Don't block the app - try to fetch order anyway
      console.log('Proceeding to fetch order despite database test error...');
      fetchActiveOrder();
    }
  };

  // REMOVED: initializeLocation function - we no longer use GPS location
  // We only use the delivery address from the order, not the user's current GPS location

  // REMOVED: setDeliveryLocationFromProfile function
  // We now extract delivery address directly from order response in fetchActiveOrder

  const fetchAllOrders = async () => {
    try {
      setLoadingOrders(true);
      console.log('Fetching all orders for consumer_id:', consumer_id);
      const response = await fetch(`${API_BASE_URL}/get_all_consumer_orders.php?consumer_id=${consumer_id}`);
      const data = await response.json();
      
      console.log('All orders response:', data);
      
      if (data.success && data.orders) {
        console.log('Setting all orders:', data.orders.length, 'orders');
        setAllOrders(data.orders);
      } else {
        console.log('No orders found or error:', data.message);
        setAllOrders([]);
      }
    } catch (error) {
      console.error('Error fetching all orders:', error);
      setAllOrders([]);
    } finally {
      setLoadingOrders(false);
    }
  };

  const fetchActiveOrder = async (orderId = null) => {
    try {
      setLoading(true);
      console.log('Fetching order for consumer_id:', consumer_id, 'order_id:', orderId);
      
      const url = orderId ? 
        `${API_BASE_URL}/get_order_details.php?consumer_id=${consumer_id}&order_id=${orderId}` :
        `${API_BASE_URL}/get_active_order.php?consumer_id=${consumer_id}`;
      
      const response = await fetch(url);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      console.log('Order fetch response:', data);
      
      if (data.success && data.order) {
        setOrderDetails(data.order);
        setSelectedOrderId(data.order.order_id);
        // Capture rider basic info if backend provided
        if (data.order.rider) {
          setRiderInfo({
            rider_id: data.order.rider.rider_id,
            rider_name: data.order.rider.rider_name || data.order.rider.name,
            rider_phone: data.order.rider.rider_phone || data.order.rider.phone,
          });
        } else {
          setRiderInfo(null);
        }
        // Try to set shop coords if provided by backend
        const sLat = parseFloat(data.order.shop_latitude ?? data.order.shop_lat ?? data.order.shopLat ?? '');
        const sLon = parseFloat(data.order.shop_longitude ?? data.order.shop_lng ?? data.order.shopLon ?? '');
        if (!isNaN(sLat) && !isNaN(sLon)) {
          setShopLocation({ latitude: sLat, longitude: sLon });
        }
        
        // Set delivery address location from order's delivery_latitude and delivery_longitude
        // IMPORTANT: Only use the order's delivery address, NOT user's default address or GPS location
        if (data.order.delivery_latitude !== null && data.order.delivery_latitude !== undefined &&
            data.order.delivery_longitude !== null && data.order.delivery_longitude !== undefined) {
          const deliveryLat = parseFloat(data.order.delivery_latitude);
          const deliveryLon = parseFloat(data.order.delivery_longitude);
          if (!isNaN(deliveryLat) && !isNaN(deliveryLon) && 
              deliveryLat >= -90 && deliveryLat <= 90 && 
              deliveryLon >= -180 && deliveryLon <= 180) {
            const deliveryLocation = { latitude: deliveryLat, longitude: deliveryLon };
            console.log('Setting delivery address from order:', deliveryLocation);
            setDeliveryAddressLocation(deliveryLocation);
            // Don't set userLocation - we only use fixedDeliveryAddress for the delivery address marker
          }
        } else if (data.order.delivery_map && typeof data.order.delivery_map === 'string') {
          // Fallback: try parsing from delivery_map string if coordinates not available
          const coords = data.order.delivery_map.split(',').map(c => parseFloat(c.trim()));
          if (coords.length === 2 && !isNaN(coords[0]) && !isNaN(coords[1])) {
            const deliveryLocation = { latitude: coords[0], longitude: coords[1] };
            setDeliveryAddressLocation(deliveryLocation);
            // Don't set userLocation - we only use fixedDeliveryAddress for the delivery address marker
          }
        }
        
        // Always attempt to fetch rider location at least once
        fetchRiderLocation();
        
        // Store previous status for comparison
        if (!previousStatus.current) {
          previousStatus.current = data.order.status;
        }
        
        if (data.order.status === 'Out for Delivery') {
          setTracking(true);
          startRiderTracking(); // Start continuous tracking and status polling
        } else if (data.order.status === 'Pending' || data.order.status === 'Processing') {
          setTracking(false);
          stopRiderTracking();
          // Start status polling to detect when it goes to "Out for Delivery" or "Completed"
          if (!statusUpdateInterval.current) {
            startStatusPolling();
          }
        } else if (data.order.status === 'Completed') {
          setTracking(false);
          stopRiderTracking();
          // Show completion alert if order just became completed
          if (previousStatus.current !== 'Completed') {
            Alert.alert(
              '🎉 Order Delivered!',
              'Your order has been delivered successfully! Thank you for your purchase!',
              [{ text: 'OK' }]
            );
          }
        } else {
          setTracking(false);
          stopRiderTracking();
        }
        
        previousStatus.current = data.order.status;
      } else {
        console.log('No order found:', data.message);
        
        if (!orderId) {
          // Only show error if no specific order was requested
          Alert.alert(
            'No Orders Found', 
            'You don\'t have any orders to track.',
            [
              { text: 'OK', onPress: () => navigation.goBack() }
            ]
          );
        }
      }
    } catch (error) {
      console.error('Error fetching order:', error);
      Alert.alert(
        'Error', 
        `Failed to fetch order details: ${error.message}`,
        [
          { text: 'OK', onPress: () => navigation.goBack() }
        ]
      );
    } finally {
      setLoading(false);
    }
  };

  const selectOrder = (order) => {
    setShowOrderList(false);
    fetchActiveOrder(order.order_id);
  };

  const fetchRiderLocation = async () => {
    if (!orderDetails) return;
    
    try {
      const response = await fetch(`${API_BASE_URL}/get_rider_location.php?order_id=${orderDetails.order_id}`);
      
      // Check if response is OK
      if (!response.ok) {
        const text = await response.text();
        console.warn('Rider location fetch failed - HTTP error:', response.status, text.substring(0, 200));
        setRiderLocation(null);
        setRiderNotice('Unable to fetch rider location.');
        return;
      }
      
      // Check content type
      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        const text = await response.text();
        console.warn('Rider location fetch failed - Invalid content type:', contentType, text.substring(0, 200));
        setRiderLocation(null);
        setRiderNotice('Invalid response from server.');
        return;
      }
      
      const data = await response.json();
      console.log('Rider location response:', JSON.stringify(data, null, 2));

      // Handle error response from backend
      if (!data.success) {
        console.warn('Backend returned error:', data.message);
        setRiderLocation(null);
        setRiderNotice(data.message || 'Unable to fetch rider location.');
        return;
      }
      
      // Parse new backend response structure: data.data.location and data.data.order or data.data.delivery
      // Check if data.data exists first
      if (!data.data) {
          setRiderLocation(null);
        setRiderNotice(data.message || 'No data received from server.');
        return;
      }
      
      const riderLoc = data.data.location;
      const orderData = data.data.order || null;
      const deliveryData = data.data.delivery || null;
      
      // If location data exists and has valid coordinates, process it
      if (riderLoc && 
          riderLoc.latitude !== null && riderLoc.latitude !== undefined &&
          riderLoc.longitude !== null && riderLoc.longitude !== undefined) {
          const riderLat = parseFloat(riderLoc.latitude);
          const riderLon = parseFloat(riderLoc.longitude);
          
          if (!isNaN(riderLat) && !isNaN(riderLon) && 
              riderLat >= -90 && riderLat <= 90 && 
              riderLon >= -180 && riderLon <= 180) {
            setRiderLocation({ latitude: riderLat, longitude: riderLon });
            setRiderLastUpdate(riderLoc.last_updated || null);
            setRiderIsFresh(riderLoc.is_recent || false);
            
            // Update rider info if provided
            if (data.data.rider && data.data.rider.rider_id) {
              setRiderInfo({
                rider_id: data.data.rider.rider_id,
                rider_name: data.data.rider.name || '',
                rider_phone: data.data.rider.phone || '',
              });
            }
            
            // Extract delivery address coordinates (prefer delivery object, then order object)
            let deliveryLat = null;
            let deliveryLon = null;
            
            if (deliveryData && 
                deliveryData.latitude !== null && deliveryData.latitude !== undefined &&
                deliveryData.longitude !== null && deliveryData.longitude !== undefined) {
              deliveryLat = parseFloat(deliveryData.latitude);
              deliveryLon = parseFloat(deliveryData.longitude);
            } else if (orderData && 
                      orderData.delivery_latitude !== null && orderData.delivery_latitude !== undefined &&
                      orderData.delivery_longitude !== null && orderData.delivery_longitude !== undefined) {
              deliveryLat = parseFloat(orderData.delivery_latitude);
              deliveryLon = parseFloat(orderData.delivery_longitude);
            }
            
            // Store delivery address location state
            if (!isNaN(deliveryLat) && !isNaN(deliveryLon) && 
                deliveryLat >= -90 && deliveryLat <= 90 && 
                deliveryLon >= -180 && deliveryLon <= 180) {
              setDeliveryAddressLocation({ latitude: deliveryLat, longitude: deliveryLon });
            }
            
            // Store delivery address - this should be FIXED and not change
            // Don't regenerate route here - let the useEffect handle it after delivery address is set
            
            setRiderNotice(riderLoc.is_recent ? '' : 'Rider location is outdated. Waiting for live update...');
          } else {
            setRiderLocation(null);
            setRiderNotice('Invalid rider coordinates received.');
          }
      } else {
        // Location is null - rider not found or no location data yet
          setRiderLocation(null);
        const msg = data?.message || 'Waiting for rider assignment or location update...';
          setRiderNotice(msg);
        
        // Still try to extract delivery address and rider info if available
        const orderData = data.data?.order || null;
        const deliveryData = data.data?.delivery || null;
        const riderData = data.data?.rider || null;
        
        if (riderData && riderData.rider_id) {
          setRiderInfo({
            rider_id: riderData.rider_id,
            rider_name: riderData.name || '',
            rider_phone: riderData.phone || '',
          });
        }
        
        if (deliveryData && deliveryData.latitude !== null && deliveryData.latitude !== undefined &&
            deliveryData.longitude !== null && deliveryData.longitude !== undefined) {
          const deliveryLat = parseFloat(deliveryData.latitude);
          const deliveryLon = parseFloat(deliveryData.longitude);
          if (!isNaN(deliveryLat) && !isNaN(deliveryLon)) {
            setDeliveryAddressLocation({ latitude: deliveryLat, longitude: deliveryLon });
          }
        } else if (orderData && orderData.delivery_latitude !== null && orderData.delivery_latitude !== undefined &&
                   orderData.delivery_longitude !== null && orderData.delivery_longitude !== undefined) {
          const deliveryLat = parseFloat(orderData.delivery_latitude);
          const deliveryLon = parseFloat(orderData.delivery_longitude);
          if (!isNaN(deliveryLat) && !isNaN(deliveryLon)) {
            setDeliveryAddressLocation({ latitude: deliveryLat, longitude: deliveryLon });
          }
        }
      }
    } catch (error) {
      console.error('Error fetching rider location:', error);
      setRiderLocation(null);
      setRiderNotice('Error fetching rider location.');
    }
  };

  const handleManualRefresh = async () => {
    if (!isMountedRef.current || !consumer_id || !selectedOrderId || refreshLockRef.current) return;
    
    const now = Date.now();
    if (now - lastRefreshTimeRef.current < 2000) return; // Debounce 2 seconds
    
    refreshLockRef.current = true;
    lastRefreshTimeRef.current = now;
    
    if (isMountedRef.current) {
      setRefreshing(true);
    }
    
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      
      const url = `${API_BASE_URL}/get_order_details.php?consumer_id=${consumer_id}&order_id=${selectedOrderId}`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      
      if (controller.signal.aborted || !isMountedRef.current) {
        refreshLockRef.current = false;
        return;
      }
      
      const data = await res.json();
      if (data.success && data.order && isMountedRef.current) {
        setOrderDetails(data.order);
        // Always try to fetch rider on refresh, even if status not yet Out for Delivery
        // This will use the updated fetchRiderLocation function which handles the new backend structure
        await fetchRiderLocation();
      }
      // Force map re-render even if coords didn't change
      if (isMountedRef.current) {
      setLastMapRefresh(Date.now());
      }
    } catch (e) {
      if (e.name === 'AbortError') {
        console.log('Manual refresh timeout');
      } else {
      console.log('Manual refresh error:', e);
      }
    } finally {
      if (isMountedRef.current) {
      setRefreshing(false);
      }
      refreshLockRef.current = false;
    }
  };

  // Status polling interval ref
  const statusUpdateInterval = useRef(null);
  const previousStatus = useRef(null);

  // Poll for order status changes
  const checkOrderStatus = async () => {
    if (!orderDetails?.order_id || !consumer_id) return;
    
    try {
      const response = await fetch(`${API_BASE_URL}/get_order_details.php?consumer_id=${consumer_id}&order_id=${orderDetails.order_id}`);
      const data = await response.json();
      
      if (data.success && data.order) {
        const currentStatus = data.order.status;
        const prevStatus = previousStatus.current;
        
        // Check if status changed to Completed
        if (prevStatus && prevStatus !== 'Completed' && currentStatus === 'Completed') {
          // Show alert when order is completed
          Alert.alert(
            '🎉 Order Delivered!',
            'Your order has been delivered successfully! Thank you for your purchase!',
            [
              {
                text: 'View Details',
                onPress: () => {
                  // Refresh order details
                  fetchActiveOrder(orderDetails.order_id);
                }
              },
              {
                text: 'OK',
                style: 'default'
              }
            ]
          );
          
          // Stop tracking since order is completed
          stopRiderTracking();
          stopStatusPolling();
          setTracking(false);
        }
        
        // Update order details if status changed
        if (currentStatus !== prevStatus) {
          setOrderDetails(data.order);
          previousStatus.current = currentStatus;
          
          // Stop tracking if order is completed or cancelled
          if (currentStatus === 'Completed' || currentStatus === 'Cancelled') {
            stopRiderTracking();
            stopStatusPolling();
            setTracking(false);
          }
        }
      }
    } catch (error) {
      console.log('Error checking order status:', error);
    }
  };

  const startStatusPolling = () => {
    // Poll for status changes every 10 seconds
    if (statusUpdateInterval.current) {
      clearInterval(statusUpdateInterval.current);
    }
    statusUpdateInterval.current = setInterval(checkOrderStatus, 10000); // Check every 10 seconds
  };

  const stopStatusPolling = () => {
    if (statusUpdateInterval.current) {
      clearInterval(statusUpdateInterval.current);
      statusUpdateInterval.current = null;
    }
  };

  const startRiderTracking = () => {
    // Start continuous rider location updates regardless of status
    const interval = setInterval(fetchRiderLocation, 5000); // Update every 5 seconds
    setRiderUpdateInterval(interval);
    
    // Also start status polling if not already started
    if (!statusUpdateInterval.current && orderDetails?.order_id) {
      previousStatus.current = orderDetails.status;
      startStatusPolling();
    }
  };

  const stopRiderTracking = () => {
    if (riderUpdateInterval) {
      clearInterval(riderUpdateInterval);
      setRiderUpdateInterval(null);
    }
    stopStatusPolling();
  };

  // Extract delivery address coordinates from order details
  // CRITICAL: ONLY use the order's delivery address coordinates (from order's address_id)
  // NEVER use consumer's default address or profile address data
  useEffect(() => {
    if (orderDetails) {
      // Priority 1: Use delivery_latitude and delivery_longitude from backend (order's address_id)
      // These come from the address table via order.address_id, NOT from consumer's default address
      if (orderDetails.delivery_latitude !== null && orderDetails.delivery_latitude !== undefined &&
          orderDetails.delivery_longitude !== null && orderDetails.delivery_longitude !== undefined) {
        const deliveryLat = parseFloat(orderDetails.delivery_latitude);
        const deliveryLon = parseFloat(orderDetails.delivery_longitude);
        if (!isNaN(deliveryLat) && !isNaN(deliveryLon) && 
            deliveryLat >= -90 && deliveryLat <= 90 && 
            deliveryLon >= -180 && deliveryLon <= 180) {
          const deliveryLocation = { latitude: deliveryLat, longitude: deliveryLon };
          console.log('Extracting delivery address from order details (from order.address_id):', deliveryLocation);
          setDeliveryAddressLocation(deliveryLocation);
        }
      }
      // Priority 2: Fallback to delivery_map string if coordinates not directly available
      // This also comes from order data, NOT consumer profile
      else if (orderDetails.delivery_map && typeof orderDetails.delivery_map === 'string') {
        const coords = orderDetails.delivery_map.split(',').map(c => parseFloat(c.trim()));
        if (coords.length === 2 && !isNaN(coords[0]) && !isNaN(coords[1])) {
          const deliveryLocation = { latitude: coords[0], longitude: coords[1] };
          console.log('Extracting delivery address from order delivery_map:', deliveryLocation);
          setDeliveryAddressLocation(deliveryLocation);
        }
      }
    }
  }, [orderDetails]);

  // Set fixed delivery address once when it's first available - this should NEVER change
  // CRITICAL: This MUST only be from order's delivery address, NEVER from consumer's default address
  // Only set it once when we first get a valid delivery address from the order, then never update it
  useEffect(() => {
    if (deliveryAddressLocation && 
        deliveryAddressLocation.latitude && 
        deliveryAddressLocation.longitude && 
        !fixedDeliveryAddress &&
        orderDetails?.order_id) { // Ensure we only set when we have order data
      console.log('Setting FIXED delivery address from ORDER (not consumer default):', deliveryAddressLocation, 'for order:', orderDetails.order_id);
      setFixedDeliveryAddress({ 
        latitude: deliveryAddressLocation.latitude, 
        longitude: deliveryAddressLocation.longitude 
      });
    }
  }, [deliveryAddressLocation, fixedDeliveryAddress, orderDetails?.order_id]);
  
  // Generate route from current rider position to FIXED delivery address
  // The delivery address (destination) is FIXED and never changes
  // Only the rider location (start point) changes as the rider moves
  // IMPORTANT: Only use the order's delivery address, never fallback to userLocation or default address
  useEffect(() => {
    if (orderDetails?.status === 'Out for Delivery' && riderLocation && fixedDeliveryAddress) {
      // Always use the FIXED delivery address as destination (from order's address_id)
      // This ensures the destination never changes, only the start point (rider) changes
      console.log('Generating route from rider to order delivery address:', {
        from: { lat: riderLocation.latitude.toFixed(6), lng: riderLocation.longitude.toFixed(6) },
        to: { lat: fixedDeliveryAddress.latitude.toFixed(6), lng: fixedDeliveryAddress.longitude.toFixed(6) }
      });
      generateRouteCoordinates(riderLocation, fixedDeliveryAddress);
    }
  }, [riderLocation, fixedDeliveryAddress, orderDetails?.status]);
  
  // Reset fixed address when order ID changes
  useEffect(() => {
    setRouteInitialized(false);
    setFixedDeliveryAddress(null); // Reset fixed address when order changes
  }, [orderDetails?.order_id]);

  const modifyOrder = async (modificationType, newValue) => {
    try {
      const response = await fetch(`${API_BASE_URL}/modify_order.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          order_id: orderDetails.order_id,
          modification_type: modificationType,
          new_value: newValue,
          consumer_id: consumer_id
        })
      });
      
      const data = await response.json();
      
      if (data.success) {
        Alert.alert('Success', 'Order modification request sent to rider');
        setOrderModifications(prev => [...prev, {
          type: modificationType,
          value: newValue,
          timestamp: new Date().toISOString()
        }]);
      } else {
        Alert.alert('Error', data.message || 'Failed to modify order');
      }
    } catch (error) {
      console.error('Error modifying order:', error);
      Alert.alert('Error', 'Failed to send modification request');
    }
  };

  const cancelOrder = async () => {
    Alert.alert(
      'Cancel Order',
      'Are you sure you want to cancel this order?',
      [
        { text: 'No', style: 'cancel' },
        { 
          text: 'Yes', 
          onPress: async () => {
            try {
              const response = await fetch(`${API_BASE_URL}/cancel_order.php`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  order_id: orderDetails.order_id,
                  consumer_id: consumer_id
                })
              });
              
              const data = await response.json();
              
              if (data.success) {
                Alert.alert('Success', 'Order cancelled successfully', [
                  { text: 'OK', onPress: () => navigation.goBack() }
                ]);
              } else {
                Alert.alert('Error', data.message || 'Failed to cancel order');
              }
            } catch (error) {
              console.error('Error cancelling order:', error);
              Alert.alert('Error', 'Failed to cancel order');
            }
          }
        }
      ]
    );
  };

  const generateRouteCoordinates = async (start, end) => {
    // Validate coordinates
    if (!start || !end || 
        !start.latitude || !start.longitude || 
        !end.latitude || !end.longitude ||
        isNaN(start.latitude) || isNaN(start.longitude) ||
        isNaN(end.latitude) || isNaN(end.longitude)) {
      console.error('Invalid coordinates for route generation:', { start, end });
      return;
    }

    // Ensure coordinates are within valid ranges
    if (start.latitude < -90 || start.latitude > 90 || start.longitude < -180 || start.longitude > 180 ||
        end.latitude < -90 || end.latitude > 90 || end.longitude < -180 || end.longitude > 180) {
      console.error('Coordinates out of valid range:', { start, end });
      return;
    }

    try {
      // 1) Try OSRM first (snaps to roads) - most accurate for real road routing
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${start.longitude},${start.latitude};${end.longitude},${end.latitude}?overview=full&geometries=geojson&steps=false&alternatives=false`;
      try {
        const osrmRes = await fetch(osrmUrl, { 
          method: 'GET',
          headers: { 'Accept': 'application/json' }
        });
        
        if (osrmRes.ok) {
        const osrmData = await osrmRes.json();
          if (osrmData.routes && osrmData.routes[0] && osrmData.routes[0].geometry && osrmData.routes[0].geometry.coordinates) {
            const coords = osrmData.routes[0].geometry.coordinates.map(([lon, lat]) => ({ 
              latitude: parseFloat(lat), 
              longitude: parseFloat(lon) 
            }));
            
            // Validate route coordinates
            const validCoords = coords.filter(coord => 
              !isNaN(coord.latitude) && !isNaN(coord.longitude) &&
              coord.latitude >= -90 && coord.latitude <= 90 &&
              coord.longitude >= -180 && coord.longitude <= 180
            );
            
            if (validCoords.length > 1) {
              console.log('OSRM route generated successfully:', {
                points: validCoords.length,
                distance: (osrmData.routes[0].distance / 1000).toFixed(2) + ' km',
                duration: Math.round(osrmData.routes[0].duration / 60) + ' min'
              });
              
              setRouteCoordinates(validCoords);
          setRouteInfo({
            distance: (osrmData.routes[0].distance / 1000).toFixed(1),
            estimatedTime: Math.round(osrmData.routes[0].duration / 60),
            routeType: 'driving'
          });
              
              if (!routeInitialized) {
          try {
                  mapRef.current?.fitToCoordinates(validCoords, { 
                    edgePadding: { top: 60, right: 60, bottom: 60, left: 60 }, 
                    animated: true 
                  });
          } catch {}
              }
          return; // success
        }
          }
        }
      } catch (osrmError) {
        console.warn('OSRM route generation failed:', osrmError.message);
      }

      // 2) Backend simulated route as secondary
      const origin = `${start.latitude},${start.longitude}`;
      const destination = `${end.latitude},${end.longitude}`;
      try {
      const response = await fetch(`${API_BASE_URL}/get_simulated_route.php?origin=${origin}&destination=${destination}`);
      const data = await response.json();
        if (data.success && data.route && data.route.coordinates) {
        const raw = data.route.coordinates;
        let normalized = [];
        if (Array.isArray(raw) && raw.length > 0) {
          if (Array.isArray(raw[0])) {
            normalized = raw.map(pair => {
              const a = Number(pair[0]);
              const b = Number(pair[1]);
              const isLatFirst = Math.abs(a) <= 90 && Math.abs(b) <= 180;
              const lat = isLatFirst ? a : b;
              const lng = isLatFirst ? b : a;
                return { latitude: parseFloat(lat), longitude: parseFloat(lng) };
            });
          } else if (typeof raw[0] === 'object' && raw[0] !== null) {
              normalized = raw.map(p => ({ 
                latitude: parseFloat(p.latitude), 
                longitude: parseFloat(p.longitude) 
              }));
          }
        }
          
          // Validate and filter coordinates
          const validCoords = normalized.filter(coord => 
            !isNaN(coord.latitude) && !isNaN(coord.longitude) &&
            coord.latitude >= -90 && coord.latitude <= 90 &&
            coord.longitude >= -180 && coord.longitude <= 180
          );
          
          if (validCoords.length > 1) {
            console.log('Backend simulated route generated:', {
              points: validCoords.length,
              distance: data.route.distance || 'N/A'
            });
            setRouteCoordinates(validCoords);
        setRouteInfo({
          distance: (data.route.distance_value / 1000).toFixed(1),
          estimatedTime: Math.round(data.route.duration_value / 60),
          routeType: 'driving'
        });
        return;
          }
        }
      } catch (backendError) {
        console.warn('Backend route generation failed:', backendError.message);
      }

      // 3) Final fallback: local simulation with more accurate calculation
      console.log('Using local route simulation as fallback');
      const coordinates = generateRealisticRoute(start, end);
      const validCoords = coordinates.filter(coord => 
        !isNaN(coord.latitude) && !isNaN(coord.longitude) &&
        coord.latitude >= -90 && coord.latitude <= 90 &&
        coord.longitude >= -180 && coord.longitude <= 180
      );
      
      if (validCoords.length > 1) {
        setRouteCoordinates(validCoords);
        const distance = calculateRouteDistance(validCoords);
        // More accurate time estimation: average 30 km/h in city, with traffic factor
        const estimatedTime = Math.round(distance * 2.0); // 2 minutes per km average
        setRouteInfo({ 
          distance: distance.toFixed(1), 
          estimatedTime, 
          routeType: 'driving' 
        });
      } else {
        console.error('Failed to generate valid route coordinates');
      }
    } catch (error) {
      console.error('Error generating route:', error);
      generateSimpleRoute(start, end);
    }
  };

  // Fit map to polyline only when route is first generated (not on every update)
  const [routeInitialized, setRouteInitialized] = useState(false);
  
  useEffect(() => {
    if (routeCoordinates.length > 1 && !routeInitialized) {
      try {
        mapRef.current?.fitToCoordinates(routeCoordinates, { edgePadding: { top: 60, right: 60, bottom: 60, left: 60 }, animated: true });
        setRouteInitialized(true);
      } catch {}
    }
  }, [routeCoordinates, routeInitialized]);
  
  // Reset route initialization when order changes
  useEffect(() => {
    setRouteInitialized(false);
  }, [orderDetails?.order_id]);

  const generateRealisticRoute = (start, end) => {
    // Create a more accurate simulated route with better waypoint calculation
    // This provides a smoother, more realistic path when routing services aren't available
    
    const coordinates = [];
    
    // Calculate direct distance to determine number of waypoints
    const directDistance = calculateDistance(start, end);
    const numWaypoints = Math.max(4, Math.min(8, Math.ceil(directDistance * 2))); // More waypoints for longer distances
    
    // Generate waypoints that simulate road-like paths
    const waypoints = [];
    waypoints.push({ latitude: start.latitude, longitude: start.longitude }); // Start
    
    // Add intermediate waypoints that create a more realistic curved path
    for (let i = 1; i < numWaypoints; i++) {
      const progress = i / numWaypoints;
      // Add slight curvature to simulate road paths (not perfectly straight)
      const curveFactor = Math.sin(progress * Math.PI) * 0.1; // Slight curve
      const latProgress = progress;
      const lngProgress = progress + curveFactor;
      
      waypoints.push({
        latitude: start.latitude + (end.latitude - start.latitude) * latProgress,
        longitude: start.longitude + (end.longitude - start.longitude) * lngProgress,
      });
    }
    
    waypoints.push({ latitude: end.latitude, longitude: end.longitude }); // End
    
    // Generate smooth path between waypoints with more points for smoother lines
    for (let i = 0; i < waypoints.length - 1; i++) {
      const current = waypoints[i];
      const next = waypoints[i + 1];
      
      // Add 5-8 points between each waypoint for smoother path
      const segments = Math.max(5, Math.min(8, Math.ceil(calculateDistance(current, next) * 10)));
      for (let j = 0; j <= segments; j++) {
        const ratio = j / segments;
        // Use easing for smoother curves
        const easedRatio = ratio * ratio * (3 - 2 * ratio); // Smoothstep function
        
        coordinates.push({
          latitude: parseFloat((current.latitude + (next.latitude - current.latitude) * easedRatio).toFixed(8)),
          longitude: parseFloat((current.longitude + (next.longitude - current.longitude) * easedRatio).toFixed(8)),
        });
      }
    }
    
    return coordinates;
  };

  const calculateRouteDistance = (coordinates) => {
    let totalDistance = 0;
    for (let i = 1; i < coordinates.length; i++) {
      totalDistance += calculateDistance(coordinates[i - 1], coordinates[i]);
    }
    return totalDistance;
  };

  const generateSimpleRoute = (start, end) => {
    // Simple linear interpolation as fallback
    const coordinates = [];
    const steps = 20;
    
    for (let i = 0; i <= steps; i++) {
      const ratio = i / steps;
      coordinates.push({
        latitude: start.latitude + (end.latitude - start.latitude) * ratio,
        longitude: start.longitude + (end.longitude - start.longitude) * ratio,
      });
    }
    
    setRouteCoordinates(coordinates);
  };

  const getOrderStatusText = (status) => {
    switch (status) {
      case 'Pending': return 'Order Pending';
      case 'Processing': return 'Processing Your Order';
      case 'Out for Delivery': return 'Out for Delivery';
      case 'Completed': return 'Delivered';
      case 'Cancelled': return 'Cancelled';
      default: return 'Unknown Status';
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3578C9" />
        <Text style={styles.loadingText}>Loading order details...</Text>
      </View>
    );
  }

  if (!orderDetails) {
    return (
      <View style={styles.errorContainer}>
        <Ionicons name="alert-circle" size={64} color="#FF6B6B" />
        <Text style={styles.errorTitle}>No Active Order</Text>
        <Text style={styles.errorText}>You don't have any active orders to track.</Text>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Text style={styles.backButtonText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isOutForDelivery = orderDetails?.status === 'Out for Delivery';

  // Map region should prioritize delivery address, then rider location
  const mapRegion = fixedDeliveryAddress ? {
    latitude: fixedDeliveryAddress.latitude,
    longitude: fixedDeliveryAddress.longitude,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  } : (isOutForDelivery && riderLocation) ? {
    latitude: riderLocation.latitude,
    longitude: riderLocation.longitude,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  } : {
    latitude: 14.0181, // Default to Tuy, Batangas
    longitude: 120.7271,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  };

  // Build Leaflet map HTML (if needed for WebView - currently using native MapView)
  const mapHTML = (() => {
    // Use delivery address instead of userLocation - this is the order's delivery address, not user's default
    const delivery = fixedDeliveryAddress ? { lat: fixedDeliveryAddress.latitude, lng: fixedDeliveryAddress.longitude } : null;
    const rider = riderLocation ? { lat: riderLocation.latitude, lng: riderLocation.longitude } : null;
    const shop = shopLocation ? { lat: shopLocation.latitude, lng: shopLocation.longitude } : null;
    const route = (isOutForDelivery && routeCoordinates?.length)
      ? routeCoordinates.map(p => [p.latitude, p.longitude])
      : [];

    // Compute initial center - prioritize delivery address
    const center = delivery || rider || shop || { lat: 14.0181, lng: 120.7271 };

    return `
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
    <style>
      html, body, #map { height: 100%; margin: 0; padding: 0; }
      .arrow {
        width: 18px; height: 18px; border-radius: 9px; background: #fff; border: 1px solid #3578C9;
        display: flex; align-items: center; justify-content: center;
      }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
    <script>
      const center = ${JSON.stringify(center)};
      const delivery = ${JSON.stringify(delivery)};
      const rider = ${JSON.stringify(rider)};
      const shop = ${JSON.stringify(shop)};
      const route = ${JSON.stringify(route)};

      const map = L.map('map', { zoomControl: true }).setView([center.lat, center.lng], 14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
      }).addTo(map);

      if (delivery) {
        const deliveryIcon = L.divIcon({
          className: '',
          html: '<div style="background:#4CAF50;width:28px;height:28px;border-radius:14px;border:2px solid #fff;display:flex;align-items:center;justify-content:center;">📍</div>',
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        });
        L.marker([delivery.lat, delivery.lng], { icon: deliveryIcon }).addTo(map).bindPopup('Delivery Address');
      }

      if (rider) {
        const riderIcon = L.divIcon({
          className: '',
          html: '<div style="background:#FF6B35;width:28px;height:28px;border-radius:14px;border:2px solid #fff;display:flex;align-items:center;justify-content:center;">🛵</div>',
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        });
        L.marker([rider.lat, rider.lng], { icon: riderIcon }).addTo(map).bindPopup('Rider Location');
      }

      if (shop) {
        const shopIcon = L.divIcon({
          className: '',
          html: '<div style="background:#6c5ce7;width:26px;height:26px;border-radius:13px;border:2px solid #fff;display:flex;align-items:center;justify-content:center;">🏪</div>',
          iconSize: [26, 26],
          iconAnchor: [13, 13]
        });
        L.marker([shop.lat, shop.lng], { icon: shopIcon }).addTo(map).bindPopup('Shop');
      }

      const showArrows = false; // disable direction arrows on the polyline
      if (route && route.length > 1) {
        const poly = L.polyline(route, { color: '#3578C9', weight: 5 }).addTo(map);
        map.fitBounds(poly.getBounds(), { padding: [40, 40] });
        // Optional direction arrows (disabled by default)
        if (showArrows) {
          for (let i = 0; i < route.length - 1; i += 10) {
            const p = route[i];
            const n = route[i+1];
            if (!p || !n) continue;
            const dy = n[0] - p[0];
            const dx = n[1] - p[1];
            const angle = Math.atan2(dx, dy) * 180 / Math.PI;
            const icon = L.divIcon({
              className: '',
              html: '<div class="arrow" style="transform: rotate(' + angle + 'deg);">➤</div>',
              iconSize: [18,18],
              iconAnchor: [9,9]
            });
            L.marker([p[0], p[1]], { icon }).addTo(map);
          }
        }
      } else if ((delivery && rider) || (delivery && shop)) {
        const points = [];
        if (delivery && rider) points.push([delivery.lat, delivery.lng], [rider.lat, rider.lng]);
        else if (delivery && shop) points.push([delivery.lat, delivery.lng], [shop.lat, shop.lng]);
        const bounds = L.latLngBounds(points);
        map.fitBounds(bounds, { padding: [40, 40] });
      }
    </script>
  </body>
</html>`;
  })();

  const mapKey = `${fixedDeliveryAddress?.latitude || ''}|${fixedDeliveryAddress?.longitude || ''}|${riderLocation?.latitude || ''}|${riderLocation?.longitude || ''}|${routeCoordinates.length}|${lastMapRefresh}`;

  return (
    <View style={styles.container}>
      <ProfileHeader
        title="Track Order"
        navigation={navigation}
        rightIcon="swap-horizontal"
        onRightPress={() => {
          setShowOrderList(true);
          fetchAllOrders();
        }}
      />

      {/* Order Status Card */}
      <View style={styles.statusCard}>
        <View style={styles.statusHeader}>
          <Text style={styles.orderNumber}>Order #{orderDetails.order_id}</Text>
          <View style={[styles.statusBadge, { backgroundColor: getOrderStatusColor(orderDetails.status) }]}>
            <Text style={styles.statusText}>{getOrderStatusText(orderDetails.status)}</Text>
          </View>
        </View>
        
        <View style={styles.orderInfo}>
          <Text style={styles.shopName}>{orderDetails.shop_name}</Text>
          {orderDetails.delivery_number && (
            <View style={styles.deliveryNumberContainer}>
              <Ionicons name="cube" size={16} color="#3578C9" />
              <Text style={styles.deliveryNumberText}>
                {getOrdinal(orderDetails.delivery_number)} Delivery
              </Text>
            </View>
          )}
          <Text style={styles.orderTime}>
            Ordered at: {new Date(orderDetails.order_date || orderDetails.created_at).toLocaleString()}
          </Text>
          {orderDetails.estimated_delivery && (
            <Text style={styles.deliveryTime}>
              Estimated delivery: {orderDetails.estimated_delivery}
            </Text>
          )}
          {!!riderInfo && (
            <View style={{ marginTop: 6 }}>
              <Text style={{ fontSize: 14, color: '#333', fontWeight: '600' }}>
                Rider: {riderInfo.rider_name || `#${riderInfo.rider_id}`}
              </Text>
              {riderInfo.rider_phone && (
                <Text style={{ fontSize: 12, color: '#666' }}>
                  {riderInfo.rider_phone}
                </Text>
              )}
              {riderLastUpdate && (
                <Text style={{ fontSize: 12, color: riderIsFresh ? '#4CAF50' : '#FF6B6B' }}>
                  Last update: {new Date(riderLastUpdate).toLocaleTimeString()} ({riderIsFresh ? 'live' : 'stale'})
                </Text>
              )}
            </View>
          )}
        </View>

        {tracking && (
          <View style={styles.trackingInfo}>
            <View style={styles.trackingRow}>
              <Ionicons name="location" size={16} color="#4CAF50" />
              <Text style={styles.trackingText}>Rider is on the way</Text>
            </View>
            {riderLocation && fixedDeliveryAddress && (
              <Text style={styles.distanceText}>
                Direct distance: {calculateDistance(fixedDeliveryAddress, riderLocation).toFixed(1)} km
              </Text>
            )}
            {!!riderNotice && (
              <Text style={[styles.distanceText, { color: '#FF6B6B' }]}>
                {riderNotice}
              </Text>
            )}
            {routeInfo && (
              <View style={styles.routeInfo}>
                <View style={styles.routeInfoRow}>
                  <Ionicons name="map" size={14} color="#666" />
                  <Text style={styles.routeInfoText}>
                    Route distance: {routeInfo.distance} km
                  </Text>
                </View>
                <View style={styles.routeInfoRow}>
                  <Ionicons name="time" size={14} color="#666" />
                  <Text style={styles.routeInfoText}>
                    Est. travel time: {routeInfo.estimatedTime} min
                  </Text>
                </View>
              </View>
            )}
          </View>
        )}
      </View>

      <View style={styles.mapContainer}>
        <MapView
          ref={mapRef}
          provider={PROVIDER_DEFAULT}
          style={styles.map}
          initialRegion={mapRegion}
          showsUserLocation={false}
          showsMyLocationButton={false}
          toolbarEnabled={false}
          showsPointsOfInterest={false}
        >
          <UrlTile urlTemplate="https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png" maximumZ={19} tileSize={256} />
          {/* Rider marker - only from rider location API */}
          {riderLocation && (() => {
            console.log('Rendering RIDER marker at:', riderLocation);
            return (
              <Marker 
                coordinate={riderLocation} 
                title="Rider" 
                pinColor="#FF6B35"
              />
            );
          })()}
          {/* Delivery address marker - ONLY from order.address_id, NEVER from consumer default address */}
          {fixedDeliveryAddress && orderDetails?.order_id && (() => {
            console.log('Rendering DELIVERY ADDRESS marker at:', fixedDeliveryAddress, 'for order:', orderDetails.order_id);
            return (
              <Marker 
                coordinate={fixedDeliveryAddress} 
                title={`Delivery Address (Order #${orderDetails.order_id})`}
                description="Order delivery address from order.address_id - NOT consumer default address"
                pinColor="#4CAF50"
              />
            );
          })()}
          {routeCoordinates.length > 1 && (
            <Polyline 
              coordinates={routeCoordinates} 
              strokeColor="#3578C9" 
              strokeWidth={5}
              lineCap="round"
              lineJoin="round"
              miterLimit={1}
            />
          )}
        </MapView>
      </View>

      {/* Rider status helper */}
      <View style={{ paddingHorizontal: 16, paddingTop: 6 }}>
        <Text style={{ color: '#666', fontSize: 12 }}>
          {riderLocation ? `Rider: ${riderLocation.latitude.toFixed(5)}, ${riderLocation.longitude.toFixed(5)}` : 'Rider location not available yet'}
        </Text>
      </View>

      {/* Order Modification Section */}
      {tracking && (
        <View style={styles.modificationSection}>
          <Text style={styles.modificationTitle}>Order Controls</Text>
          <View style={styles.modificationButtons}>
            <TouchableOpacity 
              style={styles.modifyButton}
              onPress={() => setShowModifyOrder(!showModifyOrder)}
            >
              <Ionicons name="create" size={16} color="#3578C9" />
              <Text style={styles.modifyButtonText}>Modify Order</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.cancelButton}
              onPress={cancelOrder}
            >
              <Ionicons name="close-circle" size={16} color="#FF6B6B" />
              <Text style={styles.cancelButtonText}>Cancel Order</Text>
            </TouchableOpacity>
          </View>
          
          {showModifyOrder && (
            <View style={styles.modificationOptions}>
              <TouchableOpacity 
                style={styles.optionButton}
                onPress={() => modifyOrder('change_address', 'New delivery address')}
              >
                <Ionicons name="location" size={16} color="#666" />
                <Text style={styles.optionButtonText}>Change Delivery Address</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.optionButton}
                onPress={() => modifyOrder('add_items', 'Additional items')}
              >
                <Ionicons name="add-circle" size={16} color="#666" />
                <Text style={styles.optionButtonText}>Add Items</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.optionButton}
                onPress={() => modifyOrder('special_instructions', 'Special delivery instructions')}
              >
                <Ionicons name="document-text" size={16} color="#666" />
                <Text style={styles.optionButtonText}>Special Instructions</Text>
              </TouchableOpacity>
            </View>
          )}
          
          {orderModifications.length > 0 && (
            <View style={styles.modificationHistory}>
              <Text style={styles.historyTitle}>Recent Modifications:</Text>
              {orderModifications.slice(-3).map((mod, index) => (
                <Text key={index} style={styles.historyItem}>
                  • {mod.type}: {mod.value}
                </Text>
              ))}
            </View>
          )}
        </View>
      )}

      {/* Action Buttons */}
      <View style={styles.actionButtons}>
        <TouchableOpacity 
          style={styles.refreshButton} 
          onPress={handleManualRefresh}
          disabled={!orderDetails}
        >
          <Ionicons name="refresh" size={20} color="#3578C9" />
          <Text style={styles.refreshButtonText}>{refreshing ? 'Refreshing...' : 'Refresh Location'}</Text>
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={styles.contactButton}
          onPress={() => {
            // Navigate to contact rider or shop
            Alert.alert('Contact', 'Contact feature coming soon!');
          }}
        >
          <Ionicons name="call" size={20} color="#fff" />
          <Text style={styles.contactButtonText}>Contact Rider</Text>
        </TouchableOpacity>
      </View>

      {/* Order Selection Modal */}
      {showOrderList && (
        <View style={styles.modalOverlay} pointerEvents="box-none">
          <View style={styles.modalContent} pointerEvents="box-none">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Order to Track ({allOrders.filter(order => order.status !== 'Completed' && order.status !== 'completed').length})</Text>
              <View style={styles.modalHeaderButtons}>
                <TouchableOpacity 
                  style={styles.refreshModalButton}
                  onPress={fetchAllOrders}
                >
                  <Ionicons name="refresh" size={20} color="#3578C9" />
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.closeButton}
                  onPress={() => setShowOrderList(false)}
                >
                  <Ionicons name="close" size={24} color="#666" />
                </TouchableOpacity>
              </View>
            </View>
            
            {/* Debug info */}
            <View style={styles.debugInfo}>
              <Text style={styles.debugText}>Loading: {loadingOrders ? 'Yes' : 'No'}</Text>
              <Text style={styles.debugText}>Orders: {allOrders.length}</Text>
            </View>
            
            <ScrollView 
              style={styles.orderList} 
              showsVerticalScrollIndicator={true}
              nestedScrollEnabled={true}
              keyboardShouldPersistTaps="handled"
              scrollEnabled={true}
              bounces={true}
              alwaysBounceVertical={true}
              scrollEventThrottle={16}
              onScrollBeginDrag={() => {}}
              onTouchStart={() => {}}
              pointerEvents="auto"
            >
              {allOrders
                .filter(order => order.status !== 'Completed' && order.status !== 'completed')
                .map((order) => (
                <TouchableOpacity
                  key={order.order_id}
                  style={[
                    styles.orderItem,
                    selectedOrderId === order.order_id && styles.selectedOrderItem
                  ]}
                  onPress={() => selectOrder(order)}
                >
                  <View style={styles.orderItemHeader}>
                    <Text style={styles.orderItemNumber}>Order #{order.order_id}</Text>
                    <View style={[styles.orderStatusBadge, { backgroundColor: getOrderStatusColor(order.status) }]}>
                      <Text style={styles.orderStatusText}>{order.status}</Text>
                    </View>
                  </View>
                  
                  <Text style={styles.orderItemDate}>
                    {new Date(order.order_date || order.created_at).toLocaleString()}
                  </Text>
                  
                  <Text style={styles.orderItemPrice}>
                    Total: ₱{order.total_amount || order.total_price}
                  </Text>
                  
                  {(order.shop_name || order.business_name) && (
                    <Text style={styles.orderItemShop}>
                      From: {order.shop_name || order.business_name}
                    </Text>
                  )}
                </TouchableOpacity>
              ))}
              
              {allOrders.filter(order => order.status !== 'Completed' && order.status !== 'completed').length === 0 && (
                <Text style={styles.noOrdersText}>No active orders to track</Text>
              )}
            </ScrollView>
          </View>
        </View>
      )}
    </View>
  );
}

// Helper function to get order status color
const getOrderStatusColor = (status) => {
  switch (status) {
    case 'Pending':
      return '#FFA500';
    case 'Processing':
      return '#3578C9';
    case 'Out for Delivery':
      return '#28a745';
    case 'Completed':
      return '#6c757d';
    case 'Cancelled':
      return '#dc3545';
    default:
      return '#6c757d';
  }
};

// Helper function to convert number to ordinal (1st, 2nd, 3rd, etc.)
const getOrdinal = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

// Helper function to calculate distance between two points
const calculateDistance = (point1, point2) => {
  const R = 6371; // Earth's radius in kilometers
  const dLat = (point2.latitude - point1.latitude) * Math.PI / 180;
  const dLon = (point2.longitude - point1.longitude) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(point1.latitude * Math.PI / 180) * Math.cos(point2.latitude * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#666',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    padding: 20,
  },
  errorTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 16,
    marginBottom: 8,
  },
  errorText: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
  },
  statusCard: {
    backgroundColor: '#fff',
    margin: 16,
    borderRadius: 12,
    padding: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  statusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  orderNumber: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  orderInfo: {
    marginBottom: 12,
  },
  shopName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  deliveryNumberContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  deliveryNumberText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#3578C9',
    marginLeft: 6,
  },
  orderTime: {
    fontSize: 14,
    color: '#666',
    marginBottom: 2,
  },
  deliveryTime: {
    fontSize: 14,
    color: '#3578C9',
    fontWeight: '500',
  },
  trackingInfo: {
    borderTopWidth: 1,
    borderTopColor: '#eee',
    paddingTop: 12,
  },
  trackingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  trackingText: {
    marginLeft: 8,
    fontSize: 14,
    color: '#4CAF50',
    fontWeight: '500',
  },
  distanceText: {
    fontSize: 12,
    color: '#666',
    marginLeft: 24,
  },
  routeInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  routeInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  routeInfoText: {
    marginLeft: 8,
    fontSize: 12,
    color: '#666',
  },
  mapContainer: {
    flex: 1,
    marginHorizontal: 16,
    borderRadius: 12,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  map: {
    flex: 1,
  },
  userMarker: {
    backgroundColor: '#4CAF50',
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
  },
  riderMarker: {
    backgroundColor: '#FF6B35',
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
  },
  directionArrow: {
    backgroundColor: '#fff',
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#3578C9',
  },
  actionButtons: {
    flexDirection: 'row',
    padding: 16,
    gap: 12,
  },
  refreshButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3578C9',
  },
  refreshButtonText: {
    marginLeft: 8,
    color: '#3578C9',
    fontSize: 16,
    fontWeight: '500',
  },
  contactButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3578C9',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  contactButtonText: {
    marginLeft: 8,
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
  modificationSection: {
    backgroundColor: '#fff',
    margin: 16,
    borderRadius: 12,
    padding: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  modificationTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
  },
  modificationButtons: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  modifyButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f8ff',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3578C9',
  },
  modifyButtonText: {
    marginLeft: 6,
    color: '#3578C9',
    fontSize: 14,
    fontWeight: '500',
  },
  cancelButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff5f5',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FF6B6B',
  },
  cancelButtonText: {
    marginLeft: 6,
    color: '#FF6B6B',
    fontSize: 14,
    fontWeight: '500',
  },
  modificationOptions: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  optionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#f9f9f9',
    borderRadius: 6,
    marginBottom: 8,
  },
  optionButtonText: {
    marginLeft: 8,
    color: '#666',
    fontSize: 14,
  },
  modificationHistory: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  historyTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 6,
  },
  historyItem: {
    fontSize: 12,
    color: '#666',
    marginBottom: 2,
  },
  modalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    margin: 20,
    maxHeight: '90%',
    width: '95%',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    flex: 1,
  },
  modalHeaderButtons: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  refreshModalButton: {
    padding: 4,
    marginRight: 8,
  },
  closeButton: {
    padding: 4,
  },
  orderList: {
    maxHeight: 600,
    paddingVertical: 10,
  },
  orderItem: {
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#eee',
    minHeight: 80,
  },
  selectedOrderItem: {
    backgroundColor: '#e3f2fd',
    borderColor: '#3578C9',
    borderWidth: 2,
  },
  orderItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  orderItemNumber: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  orderStatusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  orderStatusText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  orderItemDate: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  orderItemPrice: {
    fontSize: 14,
    fontWeight: '600',
    color: '#3578C9',
    marginBottom: 4,
  },
  orderItemShop: {
    fontSize: 12,
    color: '#666',
  },
  noOrdersContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  noOrdersText: {
    textAlign: 'center',
    color: '#666',
    fontSize: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    marginTop: 10,
    color: '#666',
    fontSize: 16,
  },
  debugInfo: {
    backgroundColor: '#f0f0f0',
    padding: 8,
    marginBottom: 10,
    borderRadius: 4,
  },
  debugText: {
    fontSize: 12,
    color: '#666',
    marginBottom: 2,
  },
});

