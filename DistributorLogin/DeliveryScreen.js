import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, RefreshControl, ScrollView, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Picker } from '@react-native-picker/picker';
import { LinearGradient } from 'expo-linear-gradient';
import { API_BASE_URL } from '../config/api';

export default function DeliveryScreen({ navigation, route }) {
  const backPressingRef = useRef(false);
  const handleBackPress = () => {
    if (backPressingRef.current) return;
    backPressingRef.current = true;
    navigation.goBack();
    setTimeout(() => { backPressingRef.current = false; }, 600);
  };
  
  const distributor = route?.params?.distributor;
  const initialShop = route?.params?.shop;
  const [shop, setShop] = useState(initialShop);
  const [orders, setOrders] = useState([]);
  const [riders, setRiders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  
  // Rapid-click protection
  const isMountedRef = useRef(true);
  const assignLockRef = useRef(false);
  const fetchLockRef = useRef(false);
  const lastAssignTimeRef = useRef(0);

  // Fetch shop info if not provided
  useEffect(() => {
    if (!shop && distributor?.distributor_id) {
      console.log('Fetching shop info for distributor:', distributor.distributor_id);
      fetch(`${API_BASE_URL}/get_shop_id.php?distributor_id=${distributor.distributor_id}`)
        .then(res => {
          console.log('Shop info response status:', res.status);
          return res.json();
        })
        .then(data => {
          console.log('Shop info response data:', data);
          if (data.success && data.shop_id) {
            console.log('Setting shop_id:', data.shop_id);
            setShop({ shop_id: data.shop_id });
          } else {
            console.log('Failed to get shop info:', data.message);
            Alert.alert('Error', data.message || 'Failed to fetch shop info for distributor.');
          }
        })
        .catch(e => {
          console.log('Shop info fetch error:', e);
          Alert.alert('Network Error', 'Unable to fetch shop info.');
        });
    }
  }, [distributor, shop]);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      if (!shop?.shop_id) {
        console.log('Shop ID is missing:', shop);
        throw new Error('Shop ID is missing. Cannot fetch orders.');
      }
      
      // Fetch orders for today only - need multiple statuses: Pending, Processing, and Out for Delivery
      // The backend automatically filters by today's date (CURDATE()) when filter_status is provided for these active statuses
      const statuses = ['Pending', 'Processing', 'Out for Delivery'];
      
      // Fetch all statuses in parallel for better performance
      const fetchPromises = statuses.map(async (status) => {
        try {
          const ordersUrl = `${API_BASE_URL}/get_orders.php?shop_id=${shop.shop_id}&filter_status=${encodeURIComponent(status)}`;
          console.log(`Fetching ${status} orders from:`, ordersUrl);
          const response = await fetch(ordersUrl);
          console.log(`${status} orders response status:`, response.status);
          if (response.ok) {
            const data = await response.json();
            if (data.success && data.orders) {
              return data.orders;
            }
          }
          return [];
        } catch (statusError) {
          console.log(`Error fetching ${status} orders:`, statusError);
          return []; // Return empty array if fetch fails
        }
      });
      
      // Wait for all requests to complete
      const results = await Promise.all(fetchPromises);
      
      // Flatten the results into a single array
      const allOrders = results.flat();
      
      console.log('Setting all today\'s orders:', allOrders.length, 'orders');
      setOrders(allOrders);
    } catch (e) {
      console.log('Orders fetch error:', e);
      Alert.alert('Network Error', `Failed to fetch orders: ${e.message}`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Fetch riders for distributor
  const fetchRiders = async () => {
    if (!distributor?.distributor_id) return;
    try {
      const response = await fetch(`${API_BASE_URL}/get_riders.php?distributor_id=${distributor.distributor_id}`);
      const data = await response.json();
      if (data.success) {
        setRiders(data.riders || []);
      }
    } catch (e) {
      console.log('Error fetching riders:', e);
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      assignLockRef.current = false;
      fetchLockRef.current = false;
    };
  }, []);

  useEffect(() => {
    console.log('Shop changed:', shop);
    if (shop && shop.shop_id) {
      console.log('Shop has shop_id, fetching orders...');
      fetchOrders();
    } else {
      console.log('No shop_id available yet');
    }
  }, [shop]);

  useEffect(() => {
    if (distributor?.distributor_id) {
      fetchRiders();
    }
  }, [distributor]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchOrders();
    fetchRiders();
  }, [shop, distributor]);

  const handleAssignRider = async (order_id, rider_id) => {
    if (!isMountedRef.current || assignLockRef.current) return;
    
    const now = Date.now();
    if (now - lastAssignTimeRef.current < 1000) return; // Debounce 1 second
    
    assignLockRef.current = true;
    lastAssignTimeRef.current = now;
    
    console.log('Assigning rider:', order_id, rider_id);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      
      const response = await fetch(`${API_BASE_URL}/assign_rider_to_order.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id, rider_id: rider_id || null }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      
      if (controller.signal.aborted || !isMountedRef.current) {
        assignLockRef.current = false;
        return;
      }
      
      const result = await response.json();
      if (result.success && isMountedRef.current) {
        // Refresh orders to show updated rider assignment
        fetchOrders();
      } else if (isMountedRef.current) {
        Alert.alert('Error', result.error || 'Failed to assign rider.');
      }
    } catch (e) {
      if (e.name === 'AbortError') {
        Alert.alert('Error', 'Request timeout. Please try again.');
      } else {
        Alert.alert('Error', 'Network error.');
      }
    } finally {
      assignLockRef.current = false;
    }
  };

  // Filter orders for "Waiting to be Delivered" (Pending/Processing - with or without rider)
  // Note: orders array already contains only today's orders (filtered by backend)
  const waitingOrders = orders.filter(order => 
    order.status === 'Pending' || order.status === 'Processing'
  );

  // Filter orders for "On-Going Delivery" (Out for Delivery)
  // Note: orders array already contains only today's orders (filtered by backend)
  const ongoingOrders = orders.filter(order => 
    order.status === 'Out for Delivery'
  );

  const renderWaitingItem = ({ item }) => (
    <View style={styles.deliveryCard}>
      <View style={styles.cardRow}>
        <View style={styles.columnCustomer}>
          <Text style={styles.customerName}>{item.consumer_name || 'Customer'}</Text>
        </View>
        <View style={styles.columnAddress}>
          <Text style={styles.addressText} numberOfLines={2}>
            {item.delivery_address || 'No address provided'}
          </Text>
        </View>
        <View style={styles.columnStatus}>
          <View style={[styles.statusBadge, styles.statusPending]}>
            <Text style={styles.statusText}>{item.status}</Text>
          </View>
        </View>
        <View style={styles.columnAction}>
          <Picker
            selectedValue={item.rider_id || 'none'}
            style={styles.riderPicker}
            onValueChange={(value) => {
              if (value === 'none') {
                handleAssignRider(item.order_id, null);
              } else {
                handleAssignRider(item.order_id, value);
              }
            }}
            mode="dropdown"
          >
            <Picker.Item label="Select Rider" value="none" />
            {riders.map((rider) => (
              <Picker.Item 
                key={rider.rider_id} 
                label={rider.name} 
                value={rider.rider_id} 
              />
            ))}
          </Picker>
        </View>
      </View>
    </View>
  );

  const renderOngoingItem = ({ item }) => (
    <View style={styles.deliveryCard}>
      <View style={styles.cardRow}>
        <View style={styles.columnCustomer}>
          <Text style={styles.customerName}>{item.consumer_name || 'Customer'}</Text>
        </View>
        <View style={styles.columnAddress}>
          <Text style={styles.addressText} numberOfLines={2}>
            {item.delivery_address || 'No address provided'}
          </Text>
          {item.estimated_delivery && (
            <Text style={styles.estimatedText}>Est: {item.estimated_delivery}</Text>
          )}
        </View>
        <View style={styles.columnStatus}>
          <View style={[styles.statusBadge, styles.statusOngoing]}>
            <Text style={styles.statusTextOngoing}>{item.status}</Text>
          </View>
        </View>
      </View>
    </View>
  );

  if (loading && orders.length === 0) {
    return (
      <View style={styles.screen}>
        <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.headerGradient}>
          <View style={styles.headerContent}>
            <TouchableOpacity onPress={handleBackPress} style={styles.headerButton}>
              <Ionicons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Delivery Management</Text>
            <View style={styles.headerButton} />
          </View>
        </LinearGradient>
        <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
          <ActivityIndicator size="large" color="#3FE0E8" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.headerGradient}>
        <View style={styles.headerContent}>
          <TouchableOpacity onPress={handleBackPress} style={styles.headerButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Delivery Management</Text>
          <View style={styles.headerButton} />
        </View>
      </LinearGradient>

      <View style={styles.container}>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3FE0E8" />}
      >
        {/* Waiting to be Delivered Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Waiting to be Delivered</Text>
          <View style={styles.tableHeader}>
            <Text style={styles.headerText}>Customer</Text>
            <Text style={styles.headerText}>Address</Text>
            <Text style={styles.headerText}>Status</Text>
            <Text style={styles.headerText}>Rider</Text>
          </View>
          {waitingOrders.length === 0 ? (
            <View style={styles.emptySection}>
              <Text style={styles.emptyText}>No orders waiting to be delivered.</Text>
            </View>
          ) : (
            <FlatList
              data={waitingOrders}
              keyExtractor={item => String(item.order_id)}
              renderItem={renderWaitingItem}
              scrollEnabled={false}
            />
          )}
        </View>

        {/* On-Going Delivery Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>On-Going Delivery</Text>
          <View style={styles.tableHeader}>
            <Text style={styles.headerText}>Customer</Text>
            <Text style={styles.headerText}>Address</Text>
            <Text style={styles.headerText}>Status</Text>
          </View>
          {ongoingOrders.length === 0 ? (
            <View style={styles.emptySection}>
              <Text style={styles.emptyText}>No ongoing deliveries.</Text>
            </View>
          ) : (
            <FlatList
              data={ongoingOrders}
              keyExtractor={item => String(item.order_id)}
              renderItem={renderOngoingItem}
              scrollEnabled={false}
            />
          )}
        </View>
      </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#3578C9',
  },
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  headerGradient: {
    paddingTop: 52,
    paddingBottom: 18,
    paddingHorizontal: 16,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  section: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#E3F2FD',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginBottom: 12,
  },
  headerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1976D2',
    textAlign: 'center',
  },
  deliveryCard: {
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#3FE0E8',
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  columnCustomer: {
    flex: 1,
    paddingRight: 8,
  },
  columnAddress: {
    flex: 2,
    paddingRight: 8,
  },
  columnStatus: {
    flex: 1,
    paddingRight: 8,
    alignItems: 'center',
  },
  columnAction: {
    flex: 1,
    alignItems: 'center',
  },
  customerName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusPending: {
    backgroundColor: '#FFF3E0',
  },
  statusOngoing: {
    backgroundColor: '#E8F5E9',
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#E65100',
  },
  statusTextOngoing: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2E7D32',
  },
  addressText: {
    fontSize: 13,
    color: '#666',
    marginBottom: 4,
  },
  estimatedText: {
    fontSize: 11,
    color: '#999',
    fontStyle: 'italic',
  },
  riderPicker: {
    minWidth: 100,
    height: 40,
    backgroundColor: '#f4f7fb',
    borderRadius: 6,
  },
  emptySection: {
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

