import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, RefreshControl, ScrollView, Platform, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Picker } from '@react-native-picker/picker';
import DateTimePicker from '@react-native-community/datetimepicker';
import { API_BASE_URL } from '../config/api';
import { useFocusEffect } from '@react-navigation/native';
import useSafeBackHandler from './hooks/useSafeBackHandler';

export default function OrdersScreen({ navigation, route }) {
  const fetchLockRef = useRef(false);
  const updateLockRef = useRef(false);
  const isActiveRef = useRef(true);
  const fetchControllerRef = useRef(null);
  const filterDebounceTimerRef = useRef(null);
  const distributor = route?.params?.distributor;
  const initialShop = route?.params?.shop;
  const [shop, setShop] = useState(initialShop);
  useSafeBackHandler(navigation);

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('Pending'); // 'Pending', 'Processing', 'Out for Delivery', 'Completed', 'Cancelled', 'Scheduled', 'Order Thru Text'
  const [filterYear, setFilterYear] = useState(null);
  const [filterMonth, setFilterMonth] = useState(null);
  const [filterDate, setFilterDate] = useState(null); // Specific date filter for completed orders
  const [showDatePicker, setShowDatePicker] = useState(false);

  const handleBackPress = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('Dashboard');
    }
  };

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

  useFocusEffect(
    useCallback(() => {
      isActiveRef.current = true;
      return () => {
        isActiveRef.current = false;
        fetchControllerRef.current?.abort();
        fetchControllerRef.current = null;
        // Clear any pending debounce timers
        if (filterDebounceTimerRef.current) {
          clearTimeout(filterDebounceTimerRef.current);
          filterDebounceTimerRef.current = null;
        }
      };
    }, [])
  );

  const fetchOrders = useCallback(async (showLoader = true) => {
    if (fetchLockRef.current) return;
    if (!shop?.shop_id && filter !== 'Order Thru Text') {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    fetchLockRef.current = true;
    if (showLoader) setLoading(true);
    try {
      fetchControllerRef.current?.abort();
      const controller = new AbortController();
      fetchControllerRef.current = controller;

      let data;
      
      // Handle "Order Thru Text" filter - fetch SMS orders
      if (filter === 'Order Thru Text') {
        if (!distributor?.distributor_id) {
          setLoading(false);
          setRefreshing(false);
          fetchLockRef.current = false;
          return;
        }
        
        const smsOrdersUrl = `${API_BASE_URL}/get_sms_orders.php?distributor_id=${distributor.distributor_id}`;
        console.log('Fetching SMS orders from:', smsOrdersUrl);
        const response = await fetch(smsOrdersUrl, { signal: controller.signal });
        
        let text;
        try {
          text = await response.text();
          console.log('SMS Orders response text:', text);
          data = JSON.parse(text);
        } catch (parseError) {
          console.error('Failed to parse SMS orders response:', parseError);
          throw new Error(`HTTP error! status: ${response.status}. Could not parse response.`);
        }
        
        if (!response.ok) {
          const errorMessage = data?.message || data?.error || `HTTP error! status: ${response.status}`;
          console.error('Server error:', errorMessage, data);
          Alert.alert('Server Error', errorMessage);
          throw new Error(errorMessage);
        }
        
        if (data.success) {
          // Transform SMS orders to match regular order format for display
          const transformedOrders = (data.orders || []).map(smsOrder => ({
            order_id: smsOrder.order_id || smsOrder.sms_order_id,
            sms_order_id: smsOrder.order_id || smsOrder.sms_order_id,
            is_sms_order: true,
            consumer_id: smsOrder.consumer_id || null,
            consumer_name: smsOrder.consumer_name || 'Unknown Consumer',
            consumer_email: smsOrder.consumer_email || null,
            address_name: smsOrder.address_name || null, // Address name from address table
            status: smsOrder.status || 'Pending',
            order_date: smsOrder.created_at,
            order_date_formatted: smsOrder.created_at,
            total_amount: 0, // Will be calculated from container prices
            items: [], // Will be populated from container info
            sender_phone_number: smsOrder.sender || smsOrder.sender_phone_number,
            message: smsOrder.message,
            created_at: smsOrder.created_at,
            updated_at: smsOrder.updated_at
          }));
          
          // Sort SMS orders by oldest first (created_at ASC) - first come, first serve
          const sortedOrders = transformedOrders.sort((a, b) => {
            const dateA = new Date(a.created_at || a.order_date || 0);
            const dateB = new Date(b.created_at || b.order_date || 0);
            // If dates are equal, sort by order_id ASC (oldest order_id first)
            if (dateA.getTime() === dateB.getTime()) {
              return (a.order_id || a.sms_order_id || 0) - (b.order_id || b.sms_order_id || 0);
            }
            return dateA.getTime() - dateB.getTime(); // Oldest first (first come, first serve)
          });
          
          console.log('Setting SMS orders:', sortedOrders);
          isActiveRef.current && setOrders(sortedOrders);
        } else {
          console.log('Failed to fetch SMS orders:', data.message);
          Alert.alert('Error', data.message || 'Failed to fetch SMS orders from server.');
        }
      } else {
        // Build URL with optional filters for regular orders
        let ordersUrl = `${API_BASE_URL}/get_orders.php?shop_id=${shop.shop_id}`;
        
        // Add filter_status parameter for active statuses (Pending, Processing, Out for Delivery)
        // This ensures only TODAY's orders are fetched for these statuses - no past orders
        const activeStatuses = ['Pending', 'Processing', 'Out for Delivery'];
        if (activeStatuses.includes(filter)) {
          ordersUrl += `&filter_status=${encodeURIComponent(filter)}`;
        }
        
        // Add date or year/month filters if filtering completed orders
        if (filter === 'Completed') {
          // Always send filter_status for Completed orders
          try {
            if (filterDate && filterDate instanceof Date && !isNaN(filterDate.getTime())) {
              // Use specific date filter (faster - filters to exact date)
              try {
                const dateStr = filterDate.toISOString().split('T')[0]; // Format: YYYY-MM-DD
                if (dateStr && dateStr.length === 10) {
                  ordersUrl += `&filter_status=Completed&filter_date=${dateStr}`;
                } else {
                  throw new Error('Invalid date string format');
                }
              } catch (e) {
                console.error('Error formatting date:', e);
                // Fallback: just send status filter without date
                ordersUrl += `&filter_status=Completed`;
              }
            } else if (filterYear && filterMonth && typeof filterYear === 'number' && typeof filterMonth === 'number') {
              // Validate year and month values
              if (filterYear >= 2000 && filterYear <= 2100 && filterMonth >= 1 && filterMonth <= 12) {
                ordersUrl += `&filter_status=Completed&filter_year=${filterYear}&filter_month=${filterMonth}`;
              } else {
                console.error('Invalid year or month values:', filterYear, filterMonth);
                ordersUrl += `&filter_status=Completed`;
              }
            } else {
              // No date filter selected - just filter by Completed status (will show recent orders)
              ordersUrl += `&filter_status=Completed`;
            }
          } catch (e) {
            console.error('Error building completed filter URL:', e);
            // Fallback: just send status filter
            ordersUrl += `&filter_status=Completed`;
          }
        }
        
        console.log('Fetching orders from:', ordersUrl);
        const response = await fetch(ordersUrl, { signal: controller.signal });
        console.log('Orders response status:', response.status);
        
        // Try to parse response as JSON even if status is not ok
        try {
          const text = await response.text();
          console.log('Response text:', text);
          data = JSON.parse(text);
        } catch (parseError) {
          console.error('Failed to parse response:', parseError);
          throw new Error(`HTTP error! status: ${response.status}. Could not parse response.`);
        }
        
        console.log('Orders response data:', data);
        
        if (!response.ok) {
          const errorMessage = data?.message || data?.error || `HTTP error! status: ${response.status}`;
          console.error('Server error:', errorMessage, data);
          Alert.alert('Server Error', errorMessage);
          throw new Error(errorMessage);
        }
        
        if (data.success) {
          console.log('Setting orders:', data.orders);
          // Debug: Log scheduled orders
          const scheduledOrders = data.orders.filter(o => o.is_scheduled == 1 || o.is_scheduled === '1' || o.is_scheduled === 1);
          console.log('Scheduled orders found:', scheduledOrders.length, scheduledOrders);
          
          // Sort orders by oldest first (first come, first serve) for specific filters (Pending, Processing, Out for Delivery, Scheduled, Order Thru Text)
          const filtersToSort = ['Pending', 'Processing', 'Out for Delivery', 'Scheduled', 'Order Thru Text'];
          let sortedOrders = data.orders;
          
          if (filtersToSort.includes(filter)) {
            sortedOrders = [...data.orders].sort((a, b) => {
              // Get order date from various possible fields
              const dateA = new Date(a.order_date || a.order_date_formatted || a.created_at || a.completed_date_formatted || 0);
              const dateB = new Date(b.order_date || b.order_date_formatted || b.created_at || b.completed_date_formatted || 0);
              
              // If dates are equal, sort by order_id ASC (oldest order_id first)
              if (dateA.getTime() === dateB.getTime()) {
                return (a.order_id || a.sms_order_id || 0) - (b.order_id || b.sms_order_id || 0);
              }
              
              return dateA.getTime() - dateB.getTime(); // Oldest first (first come, first serve)
            });
          }
          
          isActiveRef.current && setOrders(sortedOrders);
        } else {
          console.log('Failed to fetch orders:', data.message);
          Alert.alert('Error', data.message || 'Failed to fetch orders from server.');
        }
      }
    } catch (e) {
      if (e.name === 'AbortError') {
        console.log('Orders fetch aborted');
      } else {
        console.log('Orders fetch error:', e);
        // Only show alert if we haven't already shown one
        if (!e.message.includes('Server Error')) {
          Alert.alert('Network Error', `Failed to fetch orders: ${e.message}`);
        }
      }
    } finally {
      if (isActiveRef.current) {
        if (showLoader) setLoading(false);
        setRefreshing(false);
      }
      fetchLockRef.current = false;
    }
  }, [shop?.shop_id, filter, filterYear, filterMonth, filterDate, distributor?.distributor_id]);

  useEffect(() => {
    if (!isActiveRef.current) return;
    if (shop?.shop_id) {
      fetchOrders(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop?.shop_id]);

  // Reset date/year/month filters when switching away from Completed filter
  useEffect(() => {
    if (filter !== 'Completed') {
      setFilterYear(null);
      setFilterMonth(null);
      setFilterDate(null);
    }
  }, [filter]);

  // Track previous filter values to detect actual changes (not initial mount)
  const prevDateFiltersRef = useRef({ filterDate: null, filterYear: null, filterMonth: null });
  const prevFilterRef = useRef(null);
  const isInitialMountRef = useRef(true);
  
  // Fetch orders when filter changes
  useEffect(() => {
    if (!isActiveRef.current) return;
    
    // Skip initial mount for filter change
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      prevFilterRef.current = filter;
      return;
    }
    
    // Only fetch if filter actually changed
    if (prevFilterRef.current !== filter && (shop?.shop_id || (filter === 'Order Thru Text' && distributor?.distributor_id))) {
      prevFilterRef.current = filter;
      if (isActiveRef.current) {
        fetchOrders(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);
  
  // Fetch orders when date/year/month filters change (for Completed filter only)
  useEffect(() => {
    if (!isActiveRef.current) return;
    
    try {
      // Only run if we're on Completed filter and have shop_id
      if (filter === 'Completed' && shop?.shop_id) {
        const prev = prevDateFiltersRef.current;
        
        // Safe date comparison - check if dates are actually different
        let dateChanged = false;
        try {
          if (filterDate !== prev.filterDate) {
            // Check if both are dates and compare their time values
            if (filterDate instanceof Date && prev.filterDate instanceof Date) {
              dateChanged = filterDate.getTime() !== prev.filterDate.getTime();
            } else {
              dateChanged = filterDate !== prev.filterDate;
            }
          }
        } catch (e) {
          console.error('Error comparing dates:', e);
          dateChanged = filterDate !== prev.filterDate;
        }
        
        const yearChanged = filterYear !== prev.filterYear;
        const monthChanged = filterMonth !== prev.filterMonth;
        
        if (dateChanged || yearChanged || monthChanged) {
          // Update ref before fetching
          prevDateFiltersRef.current = { filterDate, filterYear, filterMonth };
          
          // Clear any existing debounce timer
          if (filterDebounceTimerRef.current) {
            clearTimeout(filterDebounceTimerRef.current);
          }
          
          // Debounce the fetch to prevent rapid calls
          filterDebounceTimerRef.current = setTimeout(() => {
            if (isActiveRef.current) {
              fetchOrders(true);
            }
            filterDebounceTimerRef.current = null;
          }, 300); // 300ms debounce
        } else {
          // Update ref even if no change (for initial mount)
          prevDateFiltersRef.current = { filterDate, filterYear, filterMonth };
        }
      } else {
        // Reset ref when switching away from Completed filter
        prevDateFiltersRef.current = { filterDate: null, filterYear: null, filterMonth: null };
      }
    } catch (error) {
      console.error('Error in date filter useEffect:', error);
      // Don't crash - just log the error
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterDate, filterYear, filterMonth, filter, shop?.shop_id]);

  useFocusEffect(
    useCallback(() => {
      if (!isActiveRef.current) return;
      if (shop?.shop_id) {
        fetchOrders(false);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shop?.shop_id])
  );

  const onRefresh = useCallback(() => {
    if (!isActiveRef.current || !shop?.shop_id) return;
    if (isActiveRef.current) {
      setRefreshing(true);
    }
    fetchOrders(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop?.shop_id]);

  const handleUpdateStatus = async (order_id, nextStatus, isSmsOrder = false) => {
    if (!order_id || !nextStatus || updateLockRef.current) return;
    const targetOrder = orders.find(o => o.order_id === order_id);
    if (!targetOrder || targetOrder.status === nextStatus) {
      return;
    }
    updateLockRef.current = true;
    try {
      let response;
      if (isSmsOrder) {
        // Update SMS order status
        response = await fetch(`${API_BASE_URL}/update_sms_order_status.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sms_order_id: order_id, status: nextStatus }),
        });
      } else {
        // Update regular order status
        response = await fetch(`${API_BASE_URL}/distributor_update_order_status.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order_id, status: nextStatus }),
        });
      }
      const result = await response.json();
      if (result.success) {
        // If SMS order was converted to regular order, it will be removed from SMS orders list
        if (isSmsOrder && result.data?.converted !== false) {
          // Remove from current list since it's been converted
          setOrders(prev => prev.filter(order => order.order_id !== order_id));
        } else {
          // Optimistically update UI
          setOrders(prev =>
            prev.map(order =>
              order.order_id === order_id
                ? { ...order, status: nextStatus }
                : order
            )
          );
        }
        Alert.alert('Success', result.message || `Order ${nextStatus}`);
        fetchOrders(false);
      } else {
        Alert.alert('Error', result.message || result.error || 'Failed to update order.');
      }
    } catch (e) {
      Alert.alert('Error', 'Network error.');
    } finally {
      setTimeout(() => {
        updateLockRef.current = false;
      }, 400);
    }
  };

  // Filtering logic
  const filteredOrders = filter === 'Scheduled'
    ? orders.filter(o => {
        // Check if order is scheduled (handle both string and number)
        const isScheduled = o.is_scheduled == 1 || o.is_scheduled === '1' || o.is_scheduled === 1;
        // Include scheduled orders regardless of status (they might be 'scheduled', 'pending', or other statuses)
        return isScheduled;
      })
    : filter === 'Order Thru Text'
    ? orders.filter(o => o.is_sms_order === true) // Show all SMS orders regardless of status
    : orders.filter(o => (o.status || '').toLowerCase() === filter.toLowerCase());

  if (!shop?.shop_id) {
    return (
      <View style={styles.screen}>
        <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.headerGradient}>
          <View style={styles.headerContent}>
            <TouchableOpacity onPress={handleBackPress} style={styles.headerButton}>
              <Ionicons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Orders</Text>
            <View style={styles.headerButton} />
          </View>
        </LinearGradient>
        <View style={[styles.container, styles.centerState]}>
          <Text style={styles.centerStateText}>Fetching shop information...</Text>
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
          <Text style={styles.headerTitle}>Orders</Text>
          <View style={styles.headerButton} />
        </View>
      </LinearGradient>

      <View style={styles.container}>
      {/* Fixed Filter Buttons */}
      <View style={styles.filterScroll}>
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false} 
          contentContainerStyle={styles.filterRow}
        >
          {['Scheduled', 'Pending', 'Processing', 'Out for Delivery', 'Completed', 'Cancelled', 'Order Thru Text'].map(f => (
            <TouchableOpacity
              key={f}
              style={[
                styles.filterBtn,
                filter === f ? styles.filterBtnActive : styles.filterBtnInactive
              ]}
              onPress={() => {
                if (!isActiveRef.current) return;
                try {
                  setFilter(f);
                } catch (error) {
                  console.error('Error setting filter:', error);
                }
              }}
              activeOpacity={0.85}
              disabled={!isActiveRef.current}
            >
              <Text style={[
                styles.filterBtnText,
                filter === f ? styles.filterBtnTextActive : styles.filterBtnTextInactive
              ]} numberOfLines={1} ellipsizeMode="tail">{f}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      {/* Date/Year/Month Filter for Completed Orders */}
      {filter === 'Completed' && (
        <View style={styles.dateFilterContainer}>
          {/* Specific Date Picker Option */}
          <View style={styles.dateFilterRow}>
            <View style={styles.dateFilterItemFull}>
              <Text style={styles.dateFilterLabel}>Select Date (Faster):</Text>
              <TouchableOpacity
                style={styles.datePickerButton}
                onPress={() => {
                  if (isActiveRef.current) {
                    setShowDatePicker(true);
                  }
                }}
              >
                <Ionicons name="calendar" size={20} color="#3FE0E8" />
                <Text style={styles.datePickerButtonText}>
                  {(() => {
                    try {
                      if (filterDate && filterDate instanceof Date && !isNaN(filterDate.getTime())) {
                        return filterDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                      }
                    } catch (e) {
                      console.error('Error formatting date:', e);
                    }
                    return 'Pick a specific date';
                  })()}
                </Text>
                {filterDate && (
                  <TouchableOpacity
                    onPress={(e) => {
                      if (!isActiveRef.current) return;
                      e.stopPropagation();
                      try {
                        // Use setTimeout to ensure state updates happen safely
                        setTimeout(() => {
                          if (isActiveRef.current) {
                            setFilterDate(null);
                            setFilterYear(null);
                            setFilterMonth(null);
                          }
                        }, 0);
                      } catch (error) {
                        console.error('Error clearing date filter:', error);
                      }
                    }}
                    style={styles.dateClearBtn}
                  >
                    <Ionicons name="close-circle" size={18} color="#EF5350" />
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            </View>
          </View>
          
          <Text style={styles.dateFilterDivider}>OR</Text>
          
          {/* Year/Month Filter Option */}
          <View style={styles.dateFilterRow}>
            <View style={styles.dateFilterItem}>
              <Text style={styles.dateFilterLabel}>Year:</Text>
              <View style={styles.datePickerWrapper}>
                <Picker
                  selectedValue={filterYear}
                  style={styles.datePicker}
                  onValueChange={(value) => {
                    if (!isActiveRef.current) return;
                    try {
                      // Use setTimeout to ensure state updates happen safely
                      setTimeout(() => {
                        if (isActiveRef.current) {
                          setFilterYear(value);
                          setFilterDate(null); // Clear date filter when using year/month
                        }
                      }, 0);
                    } catch (e) {
                      console.error('Error changing year:', e);
                    }
                  }}
                  mode="dropdown"
                >
                  <Picker.Item label="All Years" value={null} />
                  {Array.from({ length: 5 }, (_, i) => {
                    const year = new Date().getFullYear() - i;
                    return (
                      <Picker.Item key={year} label={String(year)} value={year} />
                    );
                  })}
                </Picker>
              </View>
            </View>
            <View style={styles.dateFilterItem}>
              <Text style={styles.dateFilterLabel}>Month:</Text>
              <View style={styles.datePickerWrapper}>
                <Picker
                  selectedValue={filterMonth}
                  style={styles.datePicker}
                  onValueChange={(value) => {
                    if (!isActiveRef.current) return;
                    try {
                      // Use setTimeout to ensure state updates happen safely
                      setTimeout(() => {
                        if (isActiveRef.current) {
                          setFilterMonth(value);
                          setFilterDate(null); // Clear date filter when using year/month
                        }
                      }, 0);
                    } catch (e) {
                      console.error('Error changing month:', e);
                    }
                  }}
                  mode="dropdown"
                >
                  <Picker.Item label="All Months" value={null} />
                  {[
                    { value: 1, label: 'January' },
                    { value: 2, label: 'February' },
                    { value: 3, label: 'March' },
                    { value: 4, label: 'April' },
                    { value: 5, label: 'May' },
                    { value: 6, label: 'June' },
                    { value: 7, label: 'July' },
                    { value: 8, label: 'August' },
                    { value: 9, label: 'September' },
                    { value: 10, label: 'October' },
                    { value: 11, label: 'November' },
                    { value: 12, label: 'December' },
                  ].map((month) => (
                    <Picker.Item key={month.value} label={month.label} value={month.value} />
                  ))}
                </Picker>
              </View>
            </View>
            {(filterYear || filterMonth) && (
              <TouchableOpacity
                style={styles.clearFilterBtn}
                onPress={() => {
                  if (!isActiveRef.current) return;
                  try {
                    // Use setTimeout to ensure state updates happen safely
                    setTimeout(() => {
                      if (isActiveRef.current) {
                        setFilterYear(null);
                        setFilterMonth(null);
                        setFilterDate(null);
                      }
                    }, 0);
                  } catch (error) {
                    console.error('Error clearing filters:', error);
                  }
                }}
              >
                <Ionicons name="close-circle" size={24} color="#EF5350" />
              </TouchableOpacity>
            )}
          </View>
          {(filterDate || (filterYear && filterMonth)) && (
            <Text style={styles.dateFilterHint}>
              {(() => {
                try {
                  if (filterDate && filterDate instanceof Date && !isNaN(filterDate.getTime())) {
                    return `Showing completed orders for ${filterDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`;
                  }
                  if (filterYear && filterMonth && typeof filterYear === 'number' && typeof filterMonth === 'number') {
                    const date = new Date(filterYear, filterMonth - 1);
                    if (!isNaN(date.getTime())) {
                      return `Showing completed orders for ${date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;
                    }
                  }
                  return 'Showing completed orders';
                } catch (e) {
                  console.error('Error formatting date hint:', e);
                  return 'Showing completed orders';
                }
              })()}
            </Text>
          )}
          {!filterDate && !(filterYear && filterMonth) && (
            <Text style={styles.dateFilterHint}>
              Showing recent completed orders (last 30 days). Select a date or month to filter further.
            </Text>
          )}
        </View>
      )}
      
      {/* Date Picker Modal */}
      {showDatePicker && Platform.OS === 'android' && (
        <DateTimePicker
          value={(() => {
            try {
              if (filterDate && filterDate instanceof Date && !isNaN(filterDate.getTime())) {
                return filterDate;
              }
            } catch (e) {
              console.error('Error getting date picker value:', e);
            }
            return new Date();
          })()}
          mode="date"
          display="default"
          onChange={(event, selectedDate) => {
            if (!isActiveRef.current) return;
            try {
              // Use setTimeout to ensure state updates happen safely
              setTimeout(() => {
                if (!isActiveRef.current) return;
                
                setShowDatePicker(false);
                
                // On Android, handle both 'set' and 'dismissed' events
                if (event?.type === 'set' && selectedDate && selectedDate instanceof Date && !isNaN(selectedDate.getTime())) {
                  if (isActiveRef.current) {
                    setFilterDate(selectedDate);
                    setFilterYear(null);
                    setFilterMonth(null);
                  }
                } else if (event?.type === 'dismissed') {
                  // User cancelled, just close the picker
                  if (isActiveRef.current) {
                    setShowDatePicker(false);
                  }
                }
              }, 0);
            } catch (e) {
              console.error('Error in date picker onChange:', e);
              if (isActiveRef.current) {
                setShowDatePicker(false);
              }
            }
          }}
        />
      )}
      {showDatePicker && Platform.OS === 'ios' && (
        <Modal
          visible={showDatePicker}
          transparent
          animationType="slide"
          onRequestClose={() => {
            if (isActiveRef.current) {
              setShowDatePicker(false);
            }
          }}
        >
          <View style={styles.pickerModalOverlay}>
            <View style={styles.pickerModalContent}>
              <View style={styles.pickerModalHeader}>
                <Text style={styles.pickerModalTitle}>Select Date</Text>
                <TouchableOpacity 
                  onPress={() => {
                    if (isActiveRef.current) {
                      setShowDatePicker(false);
                    }
                  }}
                >
                  <Text style={styles.pickerModalDone}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={(() => {
                  try {
                    if (filterDate && filterDate instanceof Date && !isNaN(filterDate.getTime())) {
                      return filterDate;
                    }
                  } catch (e) {
                    console.error('Error getting iOS date picker value:', e);
                  }
                  return new Date();
                })()}
                mode="date"
                display="spinner"
                onChange={(event, selectedDate) => {
                  if (!isActiveRef.current) return;
                  try {
                    // Use setTimeout to ensure state updates happen safely
                    setTimeout(() => {
                      if (!isActiveRef.current) return;
                      
                      if (selectedDate && selectedDate instanceof Date && !isNaN(selectedDate.getTime())) {
                        if (isActiveRef.current) {
                          setFilterDate(selectedDate);
                          setFilterYear(null);
                          setFilterMonth(null);
                          setShowDatePicker(false);
                        }
                      } else {
                        // Invalid date, just close picker
                        if (isActiveRef.current) {
                          setShowDatePicker(false);
                        }
                      }
                    }, 0);
                  } catch (e) {
                    console.error('Error in iOS date picker onChange:', e);
                    if (isActiveRef.current) {
                      setShowDatePicker(false);
                    }
                  }
                }}
                style={styles.pickerStyle}
              />
            </View>
          </View>
        </Modal>
      )}
      {/* Scrollable Content */}
      <FlatList
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={filteredOrders}
        keyExtractor={item => String(item.order_id)}
        refreshing={loading}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3FE0E8" />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="document-outline" size={64} color="#ccc" />
            <Text style={styles.emptyText}>{loading ? 'Loading...' : 'No orders found.'}</Text>
            {filter === 'Scheduled' && !loading && (
              <Text style={styles.emptySubtext}>No scheduled orders yet. Orders scheduled for future delivery will appear here.</Text>
            )}
            {filter === 'Order Thru Text' && !loading && (
              <Text style={styles.emptySubtext}>No SMS orders yet. Orders received via text message will appear here.</Text>
            )}
          </View>
        }
        renderItem={({ item }) => {
          const getStatusColor = (status) => {
            switch(status?.toLowerCase()) {
              case 'pending': return '#FFA726';
              case 'processing': return '#42A5F5';
              case 'out for delivery': return '#66BB6A';
              case 'completed': return '#4CAF50';
              case 'cancelled': return '#EF5350';
              case 'scheduled': return '#3FE0E8';
              default: return '#9E9E9E';
            }
          };

          const isSmsOrder = item.is_sms_order === true;

          return (
            <View style={styles.card}>
              {/* Order Header */}
              <View style={styles.orderHeader}>
                <View style={styles.orderHeaderLeft}>
                  <Text style={styles.orderId}>
                    {isSmsOrder ? 'SMS Order' : 'Order'} #{item.order_id}
                  </Text>
                  {item.is_scheduled == 1 && (
                    <View style={styles.scheduledBadge}>
                      <Ionicons name="calendar" size={12} color="#fff" />
                      <Text style={styles.scheduledBadgeText}>Scheduled</Text>
                    </View>
                  )}
                  {isSmsOrder && (
                    <View style={[styles.scheduledBadge, { backgroundColor: '#9C27B0', marginLeft: 8 }]}>
                      <Ionicons name="chatbubble" size={12} color="#fff" />
                      <Text style={styles.scheduledBadgeText}>Text</Text>
                    </View>
                  )}
                </View>
                <View style={[styles.statusBadge, { backgroundColor: getStatusColor(item.status) }]}>
                  <Text style={styles.statusBadgeText}>{item.status || 'Unknown'}</Text>
                </View>
              </View>

              {/* Consumer Info / Phone Number for SMS orders */}
              {isSmsOrder ? (
                <>
                  <View style={styles.infoRow}>
                    <Ionicons name="person-outline" size={18} color="#666" />
                    <Text style={styles.infoText}>
                      {item.address_name && item.address_name.trim() !== '' 
                        ? item.address_name 
                        : (item.consumer_name && item.consumer_name !== 'Unknown Consumer' 
                          ? item.consumer_name 
                          : 'Unknown Consumer')}
                    </Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Ionicons name="call-outline" size={18} color="#666" />
                    <Text style={styles.infoText}>{item.sender_phone_number || 'Unknown'}</Text>
                  </View>
                  {item.consumer_email && (
                    <View style={styles.infoRow}>
                      <Ionicons name="mail-outline" size={18} color="#666" />
                      <Text style={styles.infoText}>{item.consumer_email}</Text>
                    </View>
                  )}
                  {item.delivery_address && (
                    <View style={styles.infoRow}>
                      <Ionicons name="location-outline" size={18} color="#666" />
                      <Text style={styles.infoText}>{item.delivery_address}</Text>
                    </View>
                  )}
                  {item.message && (
                    <View style={styles.infoRow}>
                      <Ionicons name="chatbubble-outline" size={18} color="#666" />
                      <Text style={styles.infoText}>{item.message}</Text>
                    </View>
                  )}
                </>
              ) : (
                <View style={styles.infoRow}>
                  <Ionicons name="person-outline" size={18} color="#666" />
                  <Text style={styles.infoText}>
                    {item.address_name && item.address_name.trim() !== '' 
                      ? item.address_name 
                      : (item.consumer_name || 'Unknown Consumer')}
                  </Text>
                </View>
              )}

              {/* Scheduled Info */}
              {item.is_scheduled == 1 && item.scheduled_date_formatted && (
                <View style={styles.scheduledInfo}>
                  <Ionicons name="time-outline" size={18} color="#3FE0E8" />
                  <View style={styles.scheduledTextContainer}>
                    <Text style={styles.scheduledLabel}>Scheduled Delivery</Text>
                    <Text style={styles.scheduledText}>
                      {new Date(item.scheduled_date_formatted).toLocaleDateString('en-US', { 
                        weekday: 'short',
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      })}
                      {item.scheduled_time_formatted && ` at ${item.scheduled_time_formatted}`}
                    </Text>
                  </View>
                </View>
              )}

              {/* Recurrence Info */}
              {item.recurrence_type && item.recurrence_type !== 'none' && (
                <View style={styles.recurrenceInfo}>
                  <Ionicons name="repeat" size={18} color="#3FE0E8" />
                  <Text style={styles.recurrenceText}>
                    Repeats {item.recurrence_type === 'weekly' ? 'Weekly' : item.recurrence_type === 'biweekly' ? 'Bi-weekly' : 'Monthly'}
                  </Text>
                </View>
              )}

              {/* Order Date */}
              {!!(item.order_date_formatted || item.order_date || item.created_at_formatted || item.created_at) && (
                <View style={styles.infoRow}>
                  <Ionicons name="calendar-outline" size={18} color="#666" />
                  <Text style={styles.infoText}>
                    Ordered: {new Date(item.order_date_formatted || item.order_date || item.created_at_formatted || item.created_at).toLocaleString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </Text>
                </View>
              )}

              {/* Divider */}
              <View style={styles.divider} />

              {/* Items Section - Only show for regular orders */}
              {!isSmsOrder && (
                <>
                  <View style={styles.itemsSection}>
                    <Text style={styles.itemsTitle}>Items</Text>
                    {item.items && item.items.map((orderItem, index) => (
                      <View key={`${item.order_id}-${index}`} style={styles.itemRow}>
                        <View style={styles.itemInfo}>
                          <Text style={styles.itemName}>{orderItem.container_name || orderItem.Container_Name || orderItem.item_name}</Text>
                          <Text style={styles.itemQuantity}>Qty: {orderItem.quantity}</Text>
                        </View>
                        <Text style={styles.itemPrice}>₱{parseFloat(orderItem.price).toFixed(2)}</Text>
                      </View>
                    ))}
                  </View>

                  {/* Total Price */}
                  <View style={styles.totalSection}>
                    <Text style={styles.totalLabel}>Total Amount</Text>
                    <Text style={styles.totalPrice}>₱{parseFloat(item.total_amount || item.total_price || 0).toFixed(2)}</Text>
                  </View>
                </>
              )}

              {/* Status Update */}
              <View style={styles.statusUpdateSection}>
                <Text style={styles.statusUpdateLabel}>Update Status</Text>
                <View style={styles.pickerContainer}>
                  <Picker
                    selectedValue={item.status}
                    style={styles.statusPicker}
                    itemStyle={{ fontSize: 15, color: '#333' }}
                    onValueChange={value => handleUpdateStatus(item.order_id, value, isSmsOrder)}
                    mode="dropdown"
                    enabled={item.status !== 'scheduled'}
                  >
                    {item.status === 'scheduled' ? (
                      <Picker.Item key="scheduled" label="Scheduled (Auto-processes on date)" value="scheduled" />
                    ) : (
                      ['Pending','Processing','Out for Delivery','Completed','Cancelled'].map(statusOption => (
                        <Picker.Item key={statusOption} label={statusOption} value={statusOption} />
                      ))
                    )}
                  </Picker>
                </View>
              </View>
            </View>
          );
        }}
      />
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
    backgroundColor: '#f5f7fa',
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
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  centerState: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerStateText: {
    marginTop: 24,
    color: '#666',
    fontSize: 16,
  },
  filterScroll: {
    backgroundColor: '#fff',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    zIndex: 9,
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    alignItems: 'center',
    minHeight: 50,
  },
  filterBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    marginHorizontal: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 80,
  },
  filterBtnActive: {
    backgroundColor: '#3FE0E8',
    borderColor: '#3FE0E8',
    shadowColor: '#3FE0E8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  filterBtnInactive: {
    backgroundColor: '#f8f9fa',
    borderColor: '#e0e0e0',
  },
  filterBtnText: {
    fontWeight: '600',
    fontSize: 14,
    letterSpacing: 0.3,
  },
  filterBtnTextActive: {
    color: '#fff',
  },
  filterBtnTextInactive: {
    color: '#666',
  },
  dateFilterContainer: {
    backgroundColor: '#fff',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  dateFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateFilterItem: {
    flex: 1,
    marginHorizontal: 4,
  },
  dateFilterLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  datePickerWrapper: {
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    overflow: 'hidden',
  },
  datePicker: {
    height: 45,
    backgroundColor: 'transparent',
  },
  clearFilterBtn: {
    padding: 8,
    marginLeft: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dateFilterHint: {
    marginTop: 8,
    fontSize: 12,
    color: '#3FE0E8',
    fontWeight: '600',
    textAlign: 'center',
  },
  dateFilterItemFull: {
    flex: 1,
  },
  datePickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    paddingHorizontal: 12,
    paddingVertical: 12,
    justifyContent: 'space-between',
  },
  datePickerButtonText: {
    flex: 1,
    fontSize: 15,
    color: '#333',
    marginLeft: 8,
    fontWeight: '500',
  },
  dateClearBtn: {
    marginLeft: 8,
  },
  dateFilterDivider: {
    textAlign: 'center',
    color: '#999',
    fontSize: 12,
    fontWeight: '600',
    marginVertical: 8,
  },
  pickerModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  pickerModalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 20,
  },
  pickerModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  pickerModalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
  },
  pickerModalDone: {
    fontSize: 16,
    fontWeight: '600',
    color: '#3FE0E8',
  },
  pickerStyle: {
    width: '100%',
    height: 200,
  },
  card: { 
    backgroundColor: '#fff', 
    borderRadius: 16, 
    padding: 18, 
    marginHorizontal: 16,
    marginBottom: 16, 
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
    borderWidth: 1,
    borderColor: '#f0f0f0',
  },
  orderHeader: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'flex-start',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  orderHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    flex: 1,
  },
  orderId: { 
    fontSize: 20, 
    fontWeight: 'bold', 
    color: '#1A5276',
    marginRight: 8,
  },
  scheduledBadge: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    backgroundColor: '#3FE0E8', 
    paddingHorizontal: 10, 
    paddingVertical: 5, 
    borderRadius: 12,
    marginTop: 4,
  },
  scheduledBadgeText: { 
    color: '#fff', 
    fontSize: 11, 
    fontWeight: '700', 
    marginLeft: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginLeft: 8,
  },
  statusBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  infoText: {
    fontSize: 15,
    color: '#333',
    marginLeft: 10,
    flex: 1,
  },
  scheduledInfo: { 
    flexDirection: 'row', 
    alignItems: 'flex-start',
    marginTop: 8,
    marginBottom: 12,
    backgroundColor: '#e0f7fa',
    padding: 12,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#3FE0E8',
  },
  scheduledTextContainer: {
    flex: 1,
    marginLeft: 10,
  },
  scheduledLabel: {
    fontSize: 11,
    color: '#666',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
    fontWeight: '600',
  },
  scheduledText: { 
    fontSize: 15, 
    color: '#1A5276', 
    fontWeight: '600',
  },
  recurrenceInfo: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    marginTop: 8,
    marginBottom: 12,
    backgroundColor: '#e0f7fa',
    padding: 12,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#3FE0E8',
  },
  recurrenceText: { 
    fontSize: 15, 
    color: '#3FE0E8', 
    marginLeft: 10,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    backgroundColor: '#e0e0e0',
    marginVertical: 16,
  },
  itemsSection: {
    marginBottom: 16,
  },
  itemsTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1A5276',
    marginBottom: 12,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    marginBottom: 8,
  },
  itemInfo: {
    flex: 1,
  },
  itemName: {
    fontSize: 15,
    color: '#333',
    fontWeight: '600',
    marginBottom: 4,
  },
  itemQuantity: {
    fontSize: 13,
    color: '#666',
  },
  itemPrice: {
    fontSize: 16,
    color: '#1A5276',
    fontWeight: '700',
  },
  totalSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 16,
    paddingBottom: 12,
    borderTopWidth: 2,
    borderTopColor: '#e0e0e0',
    marginTop: 8,
  },
  totalLabel: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1A5276',
  },
  totalPrice: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#3FE0E8',
  },
  statusUpdateSection: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  statusUpdateLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  pickerContainer: {
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    overflow: 'hidden',
  },
  statusPicker: {
    height: 50,
    backgroundColor: 'transparent',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingTop: 8,
    paddingBottom: 20,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 80,
    paddingHorizontal: 40,
  },
  emptyText: { 
    textAlign: 'center', 
    color: '#999', 
    marginTop: 16, 
    fontSize: 18,
    fontWeight: '600',
  },
  emptySubtext: {
    textAlign: 'center',
    color: '#bbb',
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
  },
});
